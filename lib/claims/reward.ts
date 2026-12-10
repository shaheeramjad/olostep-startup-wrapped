import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { JobServices } from '../jobs/service';
import { isValidSlug } from '../jobs/service';
import { err, ok, type Result } from '../result';
import type { ShareClaim } from '../store/types';

/**
 * The share reward: share a Wrapped on X or LinkedIn, tag Olostep, send the post link and your
 * Olostep account email, and the team adds free credits by hand. Terms agreed with Olostep on
 * 2026-12-10: 1,000 credits, the first 100 claims, one per account, until 31 January 2027; the
 * credits expire 3 months after they are added.
 *
 * Nothing here checks the post itself (we don't fetch social sites): a person does, before adding
 * the credits. Rejecting a claim gives its place back.
 */
export const REWARD = {
  credits: 1_000,
  cap: 100,
  /** Claims close at the end of 31 January 2027 (UTC). */
  closesAt: '2027-02-01T00:00:00Z',
  lastDay: '31 January',
  creditsExpireMonths: 3,
  /** Claims one network can send per day, so one person can't use up the 100 places. */
  perIpPerDay: 5,
} as const;

/** Claims are kept for 180 days: long enough to review them and answer questions after. */
export const CLAIM_TTL_SECONDS = 180 * 24 * 60 * 60;

const TOTAL_KEY = 'reward:claims';
const DAY_SECONDS = 24 * 60 * 60;

/** Hosts a share can be on. Mobile and old Twitter links included. */
const POST_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
  'linkedin.com',
  'www.linkedin.com',
]);

const claimInput = z.object({
  slug: z.string().refine(isValidSlug),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  postUrl: z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          url.protocol === 'https:' && POST_HOSTS.has(url.hostname.toLowerCase()) && url.pathname.length > 1
        );
      } catch {
        return false;
      }
    }),
});

export type ClaimErrorCode =
  | 'invalid_email'
  | 'invalid_post'
  | 'not_found'
  | 'closed'
  | 'all_claimed'
  | 'already_claimed'
  | 'post_used'
  | 'rate_limited';

export interface ClaimError {
  status: number;
  code: ClaimErrorCode;
  message: string;
}

const fail = (status: number, code: ClaimErrorCode, message: string) =>
  err<ClaimError>({ status, code, message });

/** Lock keys hold hashes, so emails and links never appear in key names. */
const hashed = (kind: string, value: string) =>
  `reward:${kind}:${createHash('sha256').update(value).digest('hex').slice(0, 32)}`;

/** One claim per post: the same link can't be sent again with another email. */
function postKey(postUrl: string): string {
  const url = new URL(postUrl);
  const host = url.hostname
    .toLowerCase()
    .replace(/^(www|mobile)\./, '')
    .replace('twitter.com', 'x.com');
  return hashed('post', `${host}${url.pathname.replace(/\/+$/, '').toLowerCase()}`);
}

export const isOpen = (now: Date) => now.getTime() < Date.parse(REWARD.closesAt);

/** How many of the places are left (0 once closed). */
export async function placesLeft(services: Pick<JobServices, 'store' | 'now'>): Promise<number> {
  if (!isOpen(services.now())) return 0;
  const [taken = 0] = await services.store.getCounters([TOTAL_KEY]);
  return Math.max(0, REWARD.cap - taken);
}

type ClaimServices = Pick<JobServices, 'store' | 'now' | 'randomId' | 'logger'>;

export async function submitClaim(
  services: ClaimServices,
  body: unknown,
  requester: { key: string },
): Promise<Result<{ id: string; placesLeft: number }, ClaimError>> {
  const { store } = services;
  const now = services.now();
  if (!isOpen(now)) return fail(410, 'closed', `The share reward ended on ${REWARD.lastDay}.`);

  const parsed = claimInput.safeParse(body);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === 'email') return fail(400, 'invalid_email', 'Enter the email of your Olostep account.');
    if (field === 'postUrl')
      return fail(
        400,
        'invalid_post',
        'Paste the link to your post on X or LinkedIn (it starts with https://).',
      );
    return fail(404, 'not_found', 'We couldn’t find this Wrapped.');
  }
  const { slug, email, postUrl } = parsed.data;

  const record = await store.getRecord(slug);
  if (record?.status !== 'complete') return fail(404, 'not_found', 'We couldn’t find this Wrapped.');

  const today = now.toISOString().slice(0, 10);
  if ((await store.increment(`reward:ip:${requester.key}:${today}`, 1, DAY_SECONDS)) > REWARD.perIpPerDay) {
    return fail(429, 'rate_limited', 'That’s a lot of claims from one place. Please try again tomorrow.');
  }

  const emailLock = hashed('email', email);
  const postLock = postKey(postUrl);
  if (!(await store.acquireLock(emailLock, CLAIM_TTL_SECONDS))) {
    return fail(409, 'already_claimed', 'This Olostep account has already claimed the reward.');
  }
  if (!(await store.acquireLock(postLock, CLAIM_TTL_SECONDS))) {
    await store.releaseLock(emailLock);
    return fail(409, 'post_used', 'This post has already been used for a claim.');
  }

  // The counter is the cap: take a place atomically, and give it back if there was none.
  const taken = await store.increment(TOTAL_KEY, 1, CLAIM_TTL_SECONDS);
  if (taken > REWARD.cap) {
    await store.increment(TOTAL_KEY, -1, CLAIM_TTL_SECONDS);
    await Promise.all([store.releaseLock(emailLock), store.releaseLock(postLock)]);
    return fail(410, 'all_claimed', `All ${REWARD.cap} rewards have been claimed.`);
  }

  const claim: ShareClaim = {
    id: services.randomId(),
    slug,
    domain: record.domain,
    email,
    postUrl,
    createdAt: now.toISOString(),
    status: 'pending',
  };
  await store.putClaim(claim, CLAIM_TTL_SECONDS);
  // No email or link in logs: the id is enough to find the claim in /api/admin/claims.
  services.logger.info('share reward claimed', { claim: claim.id, domain: claim.domain, place: taken });
  return ok({ id: claim.id, placesLeft: REWARD.cap - taken });
}

const review = z.object({ id: z.string().min(1).max(32), status: z.enum(['granted', 'rejected']) });

/**
 * Marks a claim granted (credits added) or rejected (no post, no tag, not an account...). A rejected
 * claim gives back its place, its email and its post, so the person can fix it and claim again.
 */
export async function reviewClaim(
  services: Pick<JobServices, 'store' | 'now'>,
  body: unknown,
): Promise<Result<ShareClaim, { status: number; message: string }>> {
  const parsed = review.safeParse(body);
  if (!parsed.success)
    return err({ status: 400, message: 'Send { "id": "…", "status": "granted" | "rejected" }.' });
  const { store } = services;
  const claim = await store.getClaim(parsed.data.id);
  if (!claim) return err({ status: 404, message: 'No claim with that id.' });
  if (claim.status !== 'pending')
    return err({ status: 409, message: `That claim is already ${claim.status}.` });

  const updated: ShareClaim = {
    ...claim,
    status: parsed.data.status,
    reviewedAt: services.now().toISOString(),
  };
  await store.putClaim(updated, CLAIM_TTL_SECONDS);
  if (updated.status === 'rejected') {
    await store.increment(TOTAL_KEY, -1, CLAIM_TTL_SECONDS);
    await Promise.all([
      store.releaseLock(hashed('email', claim.email)),
      store.releaseLock(postKey(claim.postUrl)),
    ]);
  }
  return ok(updated);
}
