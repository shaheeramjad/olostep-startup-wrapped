import { describe, expect, test } from 'vitest';
import { DEFAULT_LIMITS } from '../../lib/config/limits';
import { aboutDuration, startWrapped, type JobServices } from '../../lib/jobs/service';
import { isAdmin } from '../../lib/limits/admin';
import { clientIp, ipKey } from '../../lib/limits/ip';
import { MemoryRateLimiter, UpstashRateLimiter, noRateLimit } from '../../lib/limits/rateLimit';
import { silentLogger } from '../../lib/log/logger';
import { ok } from '../../lib/result';
import { MemoryStore } from '../../lib/store/memory';
import type { WrappedRecord } from '../../lib/store/types';
import { UpstashStore, parseRecord, type RedisLike } from '../../lib/store/upstash';
import {
  readUsage,
  recordFinished,
  recordStarted,
  recordShare,
  recordView,
  releaseDailySlot,
  reserveDailySlot,
  utcDay,
} from '../../lib/usage/daily';

const NOW = new Date('2026-12-02T22:00:00Z');

describe('ip', () => {
  test('first x-forwarded-for entry, then x-real-ip, else null', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
    expect(clientIp(new Headers({ 'x-real-ip': ' 198.51.100.2 ' }))).toBe('198.51.100.2');
    expect(clientIp(new Headers())).toBeNull();
  });

  test('keys are salted, short and never the raw IP', () => {
    const a = ipKey('203.0.113.7', 'salt-1');
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(a).not.toContain('203');
    expect(ipKey('203.0.113.7', 'salt-2')).not.toBe(a);
    expect(ipKey(null, 'salt-1')).toBe(ipKey(null, 'salt-1'));
  });
});

describe('admin auth', () => {
  test('only the exact bearer secret passes', () => {
    const secret = 'a-long-admin-secret-value';
    expect(isAdmin(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAdmin(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAdmin(secret, secret)).toBe(false);
    expect(isAdmin(null, secret)).toBe(false);
    expect(isAdmin(`Bearer ${secret}`, null)).toBe(false);
  });
});

describe('rate limiters', () => {
  test('memory: sliding window per key, with a retry time', async () => {
    let now = 0;
    const limiter = new MemoryRateLimiter(2, 3600, () => now);
    expect((await limiter.check('a')).allowed).toBe(true);
    now = 1_000;
    expect((await limiter.check('a')).allowed).toBe(true);
    // The oldest hit (t=0) leaves the one-hour window 3,599 s from now (t=1 s).
    expect(await limiter.check('a')).toEqual({ allowed: false, retryAfterSeconds: 3599 });
    expect((await limiter.check('b')).allowed).toBe(true);
    now = 3_600_001;
    expect((await limiter.check('a')).allowed).toBe(true);
    expect(await noRateLimit.check('x')).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });

  test('upstash: maps success and reset', async () => {
    const fake = (success: boolean) => ({ limit: async () => ({ success, reset: 90_500 }) }) as never;
    expect(await new UpstashRateLimiter(fake(true), () => 0).check('k')).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
    expect(await new UpstashRateLimiter(fake(false), () => 0).check('k')).toEqual({
      allowed: false,
      retryAfterSeconds: 91,
    });
  });
});

/** Just enough Redis for the store, in memory. */
class FakeRedis implements RedisLike {
  readonly data = new Map<string, unknown>();
  readonly ttl = new Map<string, number>();
  async get<T>(key: string) {
    return (this.data.get(key) as T) ?? null;
  }
  async set(key: string, value: unknown, options: { ex?: number; nx?: boolean } = {}) {
    if (options.nx && this.data.has(key)) return null;
    this.data.set(key, JSON.parse(JSON.stringify(value)));
    if (options.ex) this.ttl.set(key, options.ex);
    return 'OK';
  }
  async del(...keys: string[]) {
    keys.forEach((k) => this.data.delete(k));
    return keys.length;
  }
  async incrby(key: string, by: number) {
    const value = Number(this.data.get(key) ?? 0) + by;
    this.data.set(key, value);
    return value;
  }
  async expire(key: string, seconds: number) {
    this.ttl.set(key, seconds);
    return 1;
  }
  async mget<T>(...keys: string[]) {
    return keys.map((k) => (this.data.get(k) as T) ?? null);
  }
  private board(key: string) {
    const board = (this.data.get(key) as Map<string, number> | undefined) ?? new Map<string, number>();
    this.data.set(key, board);
    return board;
  }
  async zadd(key: string, { score, member }: { score: number; member: string }) {
    this.board(key).set(member, score);
    return 1;
  }
  async zcount(key: string, min: number | string, max: number | string) {
    // Only the shape the store uses: ('-inf', '(n'), strictly below n.
    expect(min).toBe('-inf');
    const below = Number(String(max).slice(1));
    return [...this.board(key).values()].filter((s) => s < below).length;
  }
  async zcard(key: string) {
    return this.board(key).size;
  }
  async zrange(key: string, min: number, max: number) {
    return [...this.board(key).entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(min, max + 1)
      .flat();
  }
  async rpush(key: string, ...values: string[]) {
    const list = (this.data.get(key) as string[] | undefined) ?? [];
    list.push(...values);
    this.data.set(key, list);
    return list.length;
  }
  async lrange<T>(key: string, start: number, end: number) {
    const list = (this.data.get(key) as T[] | undefined) ?? [];
    return list.slice(start, end === -1 ? undefined : end + 1);
  }
}

const record: WrappedRecord = {
  slug: 'acme-dev-abc234',
  domain: 'acme.dev',
  url: 'https://acme.dev',
  status: 'running',
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  steps: { homepage: 'done' },
  input: { name: 'Acme' },
};

describe('UpstashStore', () => {
  test('board: top scores highest first and linked slugs', async () => {
    const redis = new FakeRedis();
    const store = new UpstashStore(redis);
    await store.setScore('shipped:2026', 'a.dev', 5, 60);
    await store.setScore('shipped:2026', 'b.dev', 50, 60);
    await store.setScore('shipped:2026', 'c.dev', 20, 60);
    expect(await store.topScores('shipped:2026', 2)).toEqual([
      { member: 'b.dev', score: 50 },
      { member: 'c.dev', score: 20 },
    ]);
    expect(await store.topScores('shipped:2026', 0)).toEqual([]);
    await store.setBoardSlug('shipped:2026', 'b.dev', 'b-dev-1', 60);
    expect(await store.getBoardSlugs('shipped:2026', ['b.dev', 'c.dev'])).toEqual(['b-dev-1', null]);
  });

  test('records, latest pointer, locks and counters, all under the prefix', async () => {
    const redis = new FakeRedis();
    const store = new UpstashStore(redis, 'test');
    await store.putRecord(record, 60);
    expect(redis.ttl.get('test:w:acme-dev-abc234')).toBe(60);
    expect(await store.getRecord('acme-dev-abc234')).toEqual(record);
    expect(await store.getRecord('missing')).toBeNull();

    await store.setLatestSlug('acme.dev', record.slug, 30);
    expect(await store.getLatestSlug('acme.dev')).toBe(record.slug);
    await store.clearLatestSlug('acme.dev');
    expect(await store.getLatestSlug('acme.dev')).toBeNull();

    expect(await store.acquireLock('run:acme.dev', 10)).toBe(true);
    expect(await store.acquireLock('run:acme.dev', 10)).toBe(false);
    await store.releaseLock('run:acme.dev');
    expect(await store.acquireLock('run:acme.dev', 10)).toBe(true);

    expect(await store.increment('c', 5, 100)).toBe(5);
    expect(redis.ttl.get('test:n:c')).toBe(100);
    redis.ttl.delete('test:n:c');
    expect(await store.increment('c', -2, 100)).toBe(3);
    expect(redis.ttl.has('test:n:c')).toBe(false);
    expect(await store.getCounters(['c', 'missing'])).toEqual([3, 0]);
    expect(await store.getCounters([])).toEqual([]);

    await store.setScore('shipped:2026', 'a.dev', 10, 500);
    await store.setScore('shipped:2026', 'b.dev', 40, 500);
    await store.setScore('shipped:2026', 'a.dev', 20, 500);
    expect(redis.ttl.get('test:board:shipped:2026')).toBe(500);
    expect(await store.rankScore('shipped:2026', 40)).toEqual({ below: 1, total: 2 });
    expect(await store.rankScore('shipped:2025', 40)).toEqual({ below: 0, total: 0 });
    expect(store.kind).toBe('upstash');
  });

  test('claims: saved once in the list, updated in place, corrupt ones skipped', async () => {
    const redis = new FakeRedis();
    const store = new UpstashStore(redis, 'test');
    expect(await store.listClaims()).toEqual([]);
    const claim = {
      id: 'c1',
      slug: 'acme-dev-abc234',
      domain: 'acme.dev',
      email: 'a@acme.dev',
      postUrl: 'https://x.com/a/status/1',
      createdAt: NOW.toISOString(),
      status: 'pending' as const,
    };
    await store.putClaim(claim, 90);
    await store.putClaim({ ...claim, status: 'granted', reviewedAt: NOW.toISOString() }, 90);
    await store.putClaim({ ...claim, id: 'c2' }, 90);
    redis.data.set('test:claim:c3', { id: 'c3' });
    await redis.rpush('test:claims', 'c3');
    expect(redis.ttl.get('test:claim:c1')).toBe(90);
    expect(redis.ttl.get('test:claims')).toBe(90);
    expect((await store.listClaims()).map((c) => [c.id, c.status])).toEqual([
      ['c1', 'granted'],
      ['c2', 'pending'],
    ]);
    expect(await store.getClaim('c2')).toEqual({ ...claim, id: 'c2' });
    expect(await store.getClaim('c3')).toBeNull();
  });

  test('corrupt or foreign data reads as missing, not as a crash', () => {
    expect(parseRecord({ slug: 'x' })).toBeNull();
    expect(parseRecord({ ...record, status: 'weird' })).toBeNull();
    expect(parseRecord({ ...record, wrapped: { version: 2 } })).toBeNull();
    expect(parseRecord(record)).toEqual(record);
  });
});

describe('daily usage and cap', () => {
  test('the cap reserves slots atomically and gives them back', async () => {
    const store = new MemoryStore(() => NOW.getTime());
    expect(await reserveDailySlot(store, NOW, 2)).toBe(true);
    expect(await reserveDailySlot(store, NOW, 2)).toBe(true);
    expect(await reserveDailySlot(store, NOW, 2)).toBe(false);
    await releaseDailySlot(store, NOW);
    expect(await reserveDailySlot(store, NOW, 2)).toBe(true);
  });

  test('started, finished, credits and LLM cost per UTC day', async () => {
    const store = new MemoryStore(() => NOW.getTime());
    await recordStarted(store, NOW);
    await recordFinished(store, NOW, 'completed', { credits: 96, llmCostUsd: 0.0012 });
    await recordFinished(store, NOW, 'failed', { credits: 3, llmCostUsd: 0 });
    const [today, yesterday] = await readUsage(store, NOW, 2);
    expect(today).toEqual({
      day: '2026-12-02',
      started: 1,
      completed: 1,
      failed: 1,
      credits: 99,
      llmCostUsd: 0.0012,
      capUsed: 0,
      sources: {},
      entries: {},
      views: {},
      shares: {},
    });
    expect(yesterday?.day).toBe('2026-12-01');
    expect(utcDay(new Date('2026-12-02T23:59:59-05:00'))).toBe('2026-12-03');
  });
});

test('Wrapped page views are counted by channel, at most N per visitor a day', async () => {
  const store = new MemoryStore(() => NOW.getTime());
  const founder = { key: 'a1', perIpPerDay: 2 };
  expect(await recordView(store, NOW, 'dm', founder)).toBe(true);
  expect(await recordView(store, NOW, 'dm', founder)).toBe(true);
  // A third reload by the same visitor is ignored.
  expect(await recordView(store, NOW, 'dm', founder)).toBe(false);
  expect(await recordView(store, NOW, 'x', { key: 'b2', perIpPerDay: 2 })).toBe(true);
  // WRAPPED_VIEWS_PER_IP_PER_DAY=0 turns counting off.
  expect(await recordView(store, NOW, 'x', { key: 'c3', perIpPerDay: 0 })).toBe(false);
  const [today] = await readUsage(store, NOW, 1);
  expect(today).toMatchObject({ views: { dm: 2, x: 1 }, started: 0 });
});

test('share clicks are counted by button, at most N per visitor a day', async () => {
  const store = new MemoryStore(() => NOW.getTime());
  const visitor = { key: 'a1', perIpPerDay: 2 };
  expect(await recordShare(store, NOW, 'x', visitor)).toBe(true);
  expect(await recordShare(store, NOW, 'linkedin', visitor)).toBe(true);
  expect(await recordShare(store, NOW, 'x', visitor)).toBe(false);
  expect(await recordShare(store, NOW, 'image', { key: 'b2', perIpPerDay: 0 })).toBe(false);
  const [today] = await readUsage(store, NOW, 1);
  expect(today).toMatchObject({ shares: { x: 1, linkedin: 1 }, views: {} });
});

describe('limits in startWrapped', () => {
  const build = (limits: Partial<typeof DEFAULT_LIMITS>) => {
    const scheduled: (() => Promise<void>)[] = [];
    const store = new MemoryStore(() => NOW.getTime());
    const merged = { ...DEFAULT_LIMITS, ...limits };
    const svc: JobServices = {
      store,
      limits: merged,
      limiter: new MemoryRateLimiter(merged.perIpPerHour, 3600, () => NOW.getTime()),
      blocklist: [],
      resolve: async () => ['93.184.216.34'],
      now: () => NOW,
      randomId: (() => {
        let n = 0;
        return () => `id${String(n++).padStart(4, '0')}`;
      })(),
      schedule: (task) => scheduled.push(task),
      run: async () => ({
        ok: false,
        error: { kind: 'too_small', message: 'm', usage: { credits: [], creditsTotal: 0 } },
      }),
      logger: silentLogger,
    };
    return { svc, store, scheduled };
  };

  test('per IP: the fourth new Wrapped in an hour is refused, with a retry time', async () => {
    const { svc } = build({ perIpPerHour: 3 });
    for (const site of ['a.dev', 'b.dev', 'c.dev'])
      expect((await startWrapped(svc, { url: site }, { key: 'ip1' })).ok).toBe(true);
    const fourth = await startWrapped(svc, { url: 'd.dev' }, { key: 'ip1' });
    expect(fourth).toMatchObject({
      ok: false,
      error: {
        code: 'rate_limited',
        status: 429,
        message: 'You’ve made 3 Wrapped in the last hour. Try again in about an hour.',
      },
    });
    expect((await startWrapped(svc, { url: 'd.dev' }, { key: 'ip2' })).ok).toBe(true);
  });

  test('cache hits never count against the limits', async () => {
    const { svc } = build({ perIpPerHour: 1 });
    expect((await startWrapped(svc, { url: 'a.dev' }, { key: 'ip1' })).ok).toBe(true);
    // a.dev is running: joining it is free, even for an IP at its limit.
    expect(await startWrapped(svc, { url: 'a.dev' }, { key: 'ip1' })).toEqual(
      ok({ slug: 'a-dev-id0000', cached: false }),
    );
  });

  test('daily cap: refused until UTC midnight, and the lock is released', async () => {
    const { svc, store } = build({ dailyNewWrapped: 1, perIpPerHour: 0 });
    expect((await startWrapped(svc, { url: 'a.dev' })).ok).toBe(true);
    const second = await startWrapped(svc, { url: 'b.dev' });
    expect(second).toMatchObject({
      ok: false,
      error: { code: 'daily_cap', status: 429, retryAfterSeconds: 7200 },
    });
    expect(second.ok ? '' : second.error.message).toBe(
      'We make up to 1 new Wrapped a day to keep costs in check. New ones open again in about 2 hours.',
    );
    expect(await store.acquireLock('run:b.dev', 10)).toBe(true);
    const [today] = await readUsage(store, NOW, 1);
    expect(today).toMatchObject({ started: 1, capUsed: 1 });
  });

  test('WRAPPED_CACHE_DAYS=0: a new Wrapped starts and no reuse pointer is written', async () => {
    const { svc, store } = build({ cacheDays: 0, perIpPerHour: 0 });
    const first = await startWrapped(svc, { url: 'a.dev' });
    expect(first.ok).toBe(true);
    expect(await store.getLatestSlug('a.dev')).toBeNull();
  });

  test('a new Wrapped is counted by where it came from; reused ones are not', async () => {
    const { svc, store } = build({ perIpPerHour: 0 });
    await startWrapped(svc, { url: 'a.dev', origin: { source: 'linkedin', entry: 'receipt' } });
    await startWrapped(svc, { url: 'b.dev', origin: { source: 'made-up', entry: 'nope' } });
    await startWrapped(svc, { url: 'c.dev' });
    // Joins the running a.dev: not a new Wrapped, so not counted again.
    await startWrapped(svc, { url: 'a.dev', origin: { source: 'x', entry: 'home' } });
    const [today] = await readUsage(store, NOW, 1);
    expect(today).toMatchObject({
      started: 3,
      sources: { linkedin: 1, direct: 2 },
      entries: { receipt: 1, home: 2 },
    });
  });
});

test('aboutDuration rounds waits the way people say them', () => {
  expect(aboutDuration(30)).toBe('about 1 minute');
  expect(aboutDuration(20 * 60)).toBe('about 20 minutes');
  expect(aboutDuration(58 * 60)).toBe('about an hour');
  expect(aboutDuration(7 * 3600)).toBe('about 7 hours');
});
