import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Limits } from '../config/limits';
import type { RateLimiter } from '../limits/rateLimit';
import { recordShipped } from '../compare';
import type { Logger } from '../log/logger';
import { recordFinished, recordStarted, reserveDailySlot, usageOf } from '../usage/daily';
import { parseSource } from '../usage/source';
import { err, ok, type Result } from '../result';
import type { RunError, WrappedRequest } from '../pipeline/run';
import type { ProgressEvent, Wrapped } from '../pipeline/types';
import type { Store, WrappedRecord } from '../store/types';
import { validateStartupUrl, type Resolver, type UrlErrorCode } from '../validation/url';

/**
 * Starting and running a Wrapped: the application layer between the HTTP routes and the pipeline.
 * Everything outside (store, clock, scheduler, the pipeline itself) is injected.
 */

export interface JobServices {
  store: Store;
  limits: Limits;
  blocklist: readonly string[];
  resolve?: Resolver;
  now: () => Date;
  /** Six lowercase letters/digits for the slug. */
  randomId: () => string;
  /** Runs work after the response is sent (`after()` in Next.js). */
  schedule: (task: () => Promise<void>) => void;
  run: (
    request: WrappedRequest,
    onProgress: (event: ProgressEvent) => void,
  ) => Promise<Result<Wrapped, RunError>>;
  logger: Logger;
  /** New Wrapped per IP per hour. */
  limiter: RateLimiter;
}

export type StartErrorCode = 'invalid_input' | 'busy' | 'rate_limited' | 'daily_cap' | UrlErrorCode;

export interface StartError {
  code: StartErrorCode;
  message: string;
  /** HTTP status for the route. */
  status: 400 | 409 | 429;
  /** For 429s: when trying again makes sense. */
  retryAfterSeconds?: number;
}

/** Who is asking, as far as limits are concerned: a salted hash of their IP (lib/limits/ip.ts). */
export interface Requester {
  key: string;
}

/** "about 20 minutes", "about an hour", "about 7 hours": waits read better rounded. */
export function aboutDuration(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 55) return `about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  const hours = Math.round(minutes / 60);
  return hours <= 1 ? 'about an hour' : `about ${hours} hours`;
}

const secondsUntilUtcMidnight = (now: Date) =>
  Math.max(
    1,
    Math.ceil(
      (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) / 1000,
    ),
  );

export interface Started {
  slug: string;
  /** True when an existing, fresh Wrapped is returned instead of making a new one. */
  cached: boolean;
}

const CONTROL = /\p{Cc}/gu;

export const startRequestSchema = z.object({
  url: z.string().max(2048),
  name: z
    .string()
    .max(200)
    .transform((value) => value.replace(CONTROL, '').replace(/\s+/g, ' ').trim().slice(0, 60))
    .optional(),
  handle: z
    .string()
    .trim()
    .max(41)
    .regex(/^@?[A-Za-z0-9_.-]{1,40}$|^$/, 'Use letters, numbers, dots, dashes or underscores.')
    .optional(),
  /** Where the visit came from (lib/usage/source.ts); checked by parseSource, never rejected. */
  origin: z.unknown().optional(),
});

export const randomSlugId = () =>
  [...randomBytes(6)].map((byte) => 'abcdefghijkmnpqrstuvwxyz23456789'[byte % 32]).join('');

/** `resend.com` + `k3f9qa` → `resend-com-k3f9qa`. */
export function makeSlug(domain: string, id: string): string {
  return `${domain
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)}-${id}`;
}

const SLUG = /^[a-z0-9-]{3,80}$/;
export const isValidSlug = (slug: string) => SLUG.test(slug);

const lockKey = (domain: string) => `run:${domain}`;
const days = (n: number) => n * 24 * 60 * 60;

/** A finished Wrapped with fewer than two data cards is not reused: the founder can try again. */
export function isWorthCaching(wrapped: Wrapped): boolean {
  const { shipped, words, ai, mentions } = wrapped.cards;
  return [shipped, words, ai, mentions].filter((card) => card.status === 'ok').length >= 2;
}

async function reusable(services: JobServices, domain: string): Promise<Started | null> {
  const slug = await services.store.getLatestSlug(domain);
  if (!slug) return null;
  const record = await services.store.getRecord(slug);
  if (!record) return null;
  if (record.status === 'running') return { slug, cached: false };
  if (record.status !== 'complete') return null;
  const ageMs = services.now().getTime() - new Date(record.createdAt).getTime();
  return ageMs < days(services.limits.cacheDays) * 1000 ? { slug, cached: true } : null;
}

/**
 * Validates the request, reuses a fresh or running Wrapped for the same domain, or starts a new
 * one in the background. Returns quickly; progress lives in the store under the slug.
 */
export async function startWrapped(
  services: JobServices,
  body: unknown,
  requester: Requester = { key: 'unknown' },
): Promise<Result<Started, StartError>> {
  const input = startRequestSchema.safeParse(body);
  if (!input.success) {
    const field = input.error.issues[0]?.path[0];
    const message =
      field === 'handle' ? 'That handle has characters we can’t use.' : 'Enter your startup’s website.';
    return err({ code: 'invalid_input', message, status: 400 });
  }

  const site = await validateStartupUrl(input.data.url, {
    blocklist: services.blocklist,
    resolve: services.resolve,
  });
  if (!site.ok) return err({ code: site.error.code, message: site.error.message, status: 400 });
  const { domain } = site.value;

  // Reusing a fresh or running Wrapped costs nothing, so limits only apply below this line.
  const existing = await reusable(services, domain);
  if (existing) return ok(existing);

  const { perIpPerHour, dailyNewWrapped } = services.limits;
  if (perIpPerHour > 0) {
    const limit = await services.limiter.check(requester.key);
    if (!limit.allowed) {
      return err({
        code: 'rate_limited',
        message: `You’ve made ${perIpPerHour} Wrapped in the last hour. Try again in ${aboutDuration(limit.retryAfterSeconds)}.`,
        status: 429,
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }
  }

  if (!(await services.store.acquireLock(lockKey(domain), services.limits.deadlineSeconds + 60))) {
    // Someone started this domain a moment ago; join their run if its record is there yet.
    const joined = await reusable(services, domain);
    if (joined) return ok(joined);
    return err({
      code: 'busy',
      message: 'Someone just started this one. Try again in a few seconds.',
      status: 409,
    });
  }

  if (dailyNewWrapped > 0 && !(await reserveDailySlot(services.store, services.now(), dailyNewWrapped))) {
    await services.store.releaseLock(lockKey(domain));
    services.logger.warn('daily cap reached', { cap: dailyNewWrapped });
    return err({
      code: 'daily_cap',
      message: `We make up to ${dailyNewWrapped} new Wrapped a day to keep costs in check. New ones open again in ${aboutDuration(secondsUntilUtcMidnight(services.now()))}.`,
      status: 429,
      retryAfterSeconds: secondsUntilUtcMidnight(services.now()),
    });
  }

  const now = services.now().toISOString();
  const handle = input.data.handle?.trim();
  const record: WrappedRecord = {
    slug: makeSlug(domain, services.randomId()),
    domain,
    url: site.value.url,
    status: 'running',
    createdAt: now,
    updatedAt: now,
    steps: {},
    input: {
      ...(input.data.name ? { name: input.data.name } : {}),
      ...(handle ? { handle: handle.startsWith('@') || handle.includes('.') ? handle : `@${handle}` } : {}),
    },
  };
  await services.store.putRecord(record, days(services.limits.retentionDays));
  // WRAPPED_CACHE_DAYS=0 turns reuse off: no pointer at all (Redis refuses an expiry of 0 seconds,
  // which failed every new Wrapped on 2026-12-11).
  if (services.limits.cacheDays > 0) {
    await services.store.setLatestSlug(domain, record.slug, days(services.limits.cacheDays));
  }
  await recordStarted(services.store, services.now(), parseSource(input.data.origin));
  services.schedule(() =>
    executeJob(services, record, { site: site.value, name: record.input.name, handle: record.input.handle }),
  );
  return ok({ slug: record.slug, cached: false });
}

/** Per-day totals. Accounting must never break a job, so failures are logged, not thrown. */
async function recordUsage(
  services: JobServices,
  outcome: 'completed' | 'failed',
  usage: { credits: number; llmCostUsd: number },
): Promise<void> {
  try {
    await recordFinished(services.store, services.now(), outcome, usage);
  } catch (error) {
    services.logger.error('usage write failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Runs the pipeline for a started record and stores progress and the outcome. Never throws. */
export async function executeJob(
  services: JobServices,
  started: WrappedRecord,
  request: Omit<WrappedRequest, 'id'>,
): Promise<void> {
  const { store, limits, logger } = services;
  const ttl = days(limits.retentionDays);
  let record = started;
  // Progress writes are chained so they land in order and never overlap.
  let writes = Promise.resolve();
  const save = (next: WrappedRecord) => {
    record = next;
    writes = writes
      .then(() => store.putRecord(next, ttl))
      .catch((error: unknown) => {
        logger.error('progress write failed', {
          slug: next.slug,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    return writes;
  };

  try {
    const result = await services.run({ ...request, id: started.slug }, (event) => {
      void save({ ...record, steps: { ...record.steps, [event.step]: event.state }, updatedAt: event.at });
    });
    const updatedAt = services.now().toISOString();
    await recordUsage(
      services,
      result.ok ? 'completed' : 'failed',
      result.ok ? usageOf(result.value) : { credits: result.error.usage.creditsTotal, llmCostUsd: 0 },
    );
    if (result.ok) {
      await save({ ...record, status: 'complete', wrapped: result.value, updatedAt });
      if (!isWorthCaching(result.value)) await store.clearLatestSlug(record.domain);
      // For "more than N% of startups we've wrapped". A failed write only costs that line.
      await recordShipped(store, result.value, record.slug).catch((error: unknown) => {
        logger.error('comparison write failed', {
          slug: record.slug,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    } else {
      await save({
        ...record,
        status: 'failed',
        error: { kind: result.error.kind, message: result.error.message },
        updatedAt,
      });
      await store.clearLatestSlug(record.domain);
    }
  } catch (error) {
    logger.error('job crashed', {
      slug: record.slug,
      error: error instanceof Error ? error.message : String(error),
    });
    await save({
      ...record,
      status: 'failed',
      error: { kind: 'unreachable', message: 'We couldn’t finish this one. Please try again.' },
      updatedAt: services.now().toISOString(),
    });
    await store.clearLatestSlug(record.domain);
  } finally {
    await store.releaseLock(lockKey(record.domain));
  }
}
