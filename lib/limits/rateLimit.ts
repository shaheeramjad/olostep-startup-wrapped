import { Ratelimit } from '@upstash/ratelimit';
import type { Redis } from '@upstash/redis';

/** "At most N new Wrapped per IP per window": a sliding window, ADR 0005. */
export interface RateLimiter {
  /** Counts one attempt for `key` and says whether it is allowed. */
  check(key: string): Promise<{ allowed: boolean; retryAfterSeconds: number }>;
}

/** In-process sliding window log, for local development and tests. */
export class MemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowSeconds: number,
    private readonly now: () => number = Date.now,
  ) {}

  async check(key: string) {
    const now = this.now();
    const windowStart = now - this.windowSeconds * 1000;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > windowStart);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      const oldest = recent[0] ?? now;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + this.windowSeconds * 1000 - now) / 1000)),
      };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/** Upstash's sliding window, shared by every serverless instance. */
export class UpstashRateLimiter implements RateLimiter {
  /** Takes the Ratelimit instance (or a fake with the same `limit`) so it can be tested. */
  constructor(
    private readonly ratelimit: Pick<Ratelimit, 'limit'>,
    private readonly now: () => number = Date.now,
  ) {}

  static create(redis: Redis, limit: number, windowSeconds: number, prefix = 'sw'): UpstashRateLimiter {
    return new UpstashRateLimiter(
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
        prefix: `${prefix}:rl`,
      }),
    );
  }

  async check(key: string) {
    const result = await this.ratelimit.limit(key);
    return {
      allowed: result.success,
      retryAfterSeconds: result.success ? 0 : Math.max(1, Math.ceil((result.reset - this.now()) / 1000)),
    };
  }
}

/** A limiter that never limits, for `WRAPPED_PER_IP_PER_HOUR=0`. */
export const noRateLimit: RateLimiter = { check: async () => ({ allowed: true, retryAfterSeconds: 0 }) };
