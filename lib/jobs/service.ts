import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Limits } from '../config/limits';
import type { Logger } from '../log/logger';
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
}

export type StartErrorCode = 'invalid_input' | 'busy' | UrlErrorCode;

export interface StartError {
  code: StartErrorCode;
  message: string;
  /** HTTP status for the route. */
  status: 400 | 409;
}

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

  const existing = await reusable(services, domain);
  if (existing) return ok(existing);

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
  await services.store.setLatestSlug(domain, record.slug, days(services.limits.cacheDays));
  services.schedule(() =>
    executeJob(services, record, { site: site.value, name: record.input.name, handle: record.input.handle }),
  );
  return ok({ slug: record.slug, cached: false });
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
    if (result.ok) {
      await save({ ...record, status: 'complete', wrapped: result.value, updatedAt });
      if (!isWorthCaching(result.value)) await store.clearLatestSlug(record.domain);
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
