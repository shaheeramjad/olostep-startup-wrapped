import { z } from 'zod';
import type { Wrapped } from '../pipeline/types';
import type { Store, WrappedRecord } from './types';

/**
 * Store on Upstash Redis (REST, so it works on serverless). Production uses this; ADR 0004.
 * The Redis client is an interface so tests can pass a fake.
 */
export interface RedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown, options?: { ex?: number; nx?: boolean }): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  incrby(key: string, by: number): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  mget<T = unknown>(...keys: string[]): Promise<(T | null)[]>;
  zadd(key: string, score: { score: number; member: string }): Promise<number | null>;
  zcount(key: string, min: number | string, max: number | string): Promise<number>;
  zcard(key: string): Promise<number>;
}

/**
 * Records are checked when read, because the data outlives the code that wrote it. The Wrapped
 * itself is accepted by version; its shape is owned by lib/pipeline/types.ts.
 */
const recordSchema = z.object({
  slug: z.string(),
  domain: z.string(),
  url: z.string(),
  status: z.enum(['running', 'complete', 'failed']),
  createdAt: z.string(),
  updatedAt: z.string(),
  steps: z.record(z.string(), z.enum(['running', 'done', 'failed', 'skipped', 'timed_out'])),
  input: z.object({ name: z.string().optional(), handle: z.string().optional() }),
  wrapped: z.looseObject({ version: z.literal(1) }).optional(),
  error: z
    .object({
      kind: z.enum(['auth', 'credits', 'unreachable', 'too_small', 'not_startup']),
      message: z.string(),
    })
    .optional(),
});

export function parseRecord(value: unknown): WrappedRecord | null {
  const parsed = recordSchema.safeParse(value);
  if (!parsed.success) return null;
  return { ...parsed.data, wrapped: parsed.data.wrapped as Wrapped | undefined } as WrappedRecord;
}

export class UpstashStore implements Store {
  readonly kind = 'upstash' as const;

  constructor(
    private readonly redis: RedisLike,
    /** Namespace for every key, so one database can hold several deployments. */
    private readonly prefix = 'sw',
  ) {}

  private key(...parts: string[]) {
    return [this.prefix, ...parts].join(':');
  }

  async getRecord(slug: string) {
    return parseRecord(await this.redis.get(this.key('w', slug)));
  }

  async putRecord(record: WrappedRecord, ttlSeconds: number) {
    await this.redis.set(this.key('w', record.slug), record, { ex: ttlSeconds });
  }

  async getLatestSlug(domain: string) {
    const slug = await this.redis.get<string>(this.key('latest', domain));
    return typeof slug === 'string' ? slug : null;
  }

  async setLatestSlug(domain: string, slug: string, ttlSeconds: number) {
    await this.redis.set(this.key('latest', domain), slug, { ex: ttlSeconds });
  }

  async clearLatestSlug(domain: string) {
    await this.redis.del(this.key('latest', domain));
  }

  async acquireLock(key: string, ttlSeconds: number) {
    return (await this.redis.set(this.key('lock', key), 1, { nx: true, ex: ttlSeconds })) === 'OK';
  }

  async releaseLock(key: string) {
    await this.redis.del(this.key('lock', key));
  }

  async increment(key: string, by: number, ttlSeconds: number) {
    const value = await this.redis.incrby(this.key('n', key), by);
    // The first write creates the counter: give it its expiry once.
    if (value === by) await this.redis.expire(this.key('n', key), ttlSeconds);
    return value;
  }

  async setScore(board: string, member: string, score: number, ttlSeconds: number) {
    await this.redis.zadd(this.key('board', board), { score, member });
    await this.redis.expire(this.key('board', board), ttlSeconds);
  }

  async rankScore(board: string, score: number) {
    const key = this.key('board', board);
    const [below, total] = await Promise.all([
      this.redis.zcount(key, '-inf', `(${score}`),
      this.redis.zcard(key),
    ]);
    return { below, total };
  }

  async getCounters(keys: readonly string[]) {
    if (keys.length === 0) return [];
    const values = await this.redis.mget<number | string>(...keys.map((k) => this.key('n', k)));
    return values.map((value) => Number(value ?? 0) || 0);
  }
}
