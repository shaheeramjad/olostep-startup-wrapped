import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after } from 'next/server';
import { loadEnv } from '../config/env';
import { loadLimits, type Limits } from '../config/limits';
import { RECORDED_DIR, loadRecording, replayFetch, replayLlm } from '../dev/replay';
import { createClaudeProvider } from '../llm/claude';
import type { LlmProvider } from '../llm/types';
import { createLogger, type Logger } from '../log/logger';
import { createOlostepClient, type FetchLike } from '../olostep/client';
import { runWrapped } from '../pipeline/run';
import { Redis } from '@upstash/redis';
import { MemoryRateLimiter, UpstashRateLimiter, noRateLimit, type RateLimiter } from '../limits/rateLimit';
import { MemoryStore } from '../store/memory';
import { UpstashStore } from '../store/upstash';
import type { Store } from '../store/types';
import { parseBlocklist } from '../validation/blocklist';
import { randomSlugId, type JobServices } from './service';

/**
 * Builds the app's services once per process. Route handlers and pages call `services()`.
 *
 * Demo mode (WRAPPED_DEMO=1) replays the recorded runs in tests/fixtures/recorded with realistic
 * delays, so the whole UI works offline and spends no credits. It is for local development,
 * screenshots and end-to-end tests; sites without a recording fail like an unreachable site.
 */

export interface AppServices extends JobServices {
  demo: boolean;
  /** Salt for hashing client IPs (lib/limits/ip.ts). */
  ipSalt: string;
  /** Bearer token for /api/admin/usage; null disables the endpoint. */
  adminSecret: string | null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Delays that make a replayed run take about 15 s, shaped like a real one. */
function demoLatency(method: string, path: string, body: unknown): number {
  if (path === '/scrapes' && body && typeof body === 'object' && 'parser' in body) return 9_000;
  if (path === '/scrapes') return 900;
  if (path === '/maps') return 3_000;
  if (path === '/searches') return 2_000;
  if (path.startsWith('/crawls')) return method === 'POST' ? 600 : 400;
  if (path === '/retrieve') return 30;
  return 300;
}

function demoRunner(limits: Limits, logger: Logger): JobServices['run'] {
  return (request, onProgress) => {
    const recorded = existsSync(join(RECORDED_DIR, request.site.domain, 'olostep.json'));
    const recording = recorded ? loadRecording(request.site.domain) : null;
    const fetch: FetchLike = recording
      ? replayFetch(recording.exchanges, demoLatency).fetch
      : async () => new Response(JSON.stringify({ title: 'Not in the demo recordings' }), { status: 400 });
    const recordedLlm = replayLlm(recording?.llm ?? []);
    const llm: LlmProvider = {
      ...recordedLlm,
      generate: async (req) => {
        await sleep(700);
        return recordedLlm.generate(req);
      },
    };
    const olostep = createOlostepClient({ apiKey: 'demo', fetch, sleep: (ms) => sleep(Math.min(ms, 400)) });
    const now = recording ? new Date(recording.meta.recordedAt) : new Date();
    return runWrapped(request, { olostep, llm, logger, now: () => now }, limits, onProgress);
  };
}

function build(): AppServices {
  const env = loadEnv();
  const limits = loadLimits();
  const logger = createLogger({ app: 'startup-wrapped' }, { level: env.LOG_LEVEL });
  const demo = process.env.WRAPPED_DEMO === '1';
  if (demo) logger.warn('demo mode: replaying recorded runs, no live Olostep or LLM calls');

  const upstash =
    env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
      ? new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN })
      : null;
  const store: Store = upstash ? new UpstashStore(upstash, env.STORE_PREFIX) : new MemoryStore();
  const limiter: RateLimiter =
    limits.perIpPerHour === 0
      ? noRateLimit
      : upstash
        ? UpstashRateLimiter.create(upstash, limits.perIpPerHour, 3600, env.STORE_PREFIX)
        : new MemoryRateLimiter(limits.perIpPerHour, 3600);
  if (!upstash && process.env.VERCEL) {
    // Each serverless instance would have its own memory: progress polls and caching would break.
    logger.error(
      'no Upstash credentials on Vercel: falling back to an in-process store, which will not work across instances',
    );
  }
  if (!env.IP_HASH_SALT && process.env.VERCEL)
    logger.warn('IP_HASH_SALT is not set: IP hashes use a default salt');
  const olostep = createOlostepClient({
    apiKey: env.OLOSTEP_API_KEY,
    baseUrl: env.OLOSTEP_API_BASE_URL || undefined,
    logger,
  });
  const llm = createClaudeProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.LLM_MODEL });

  return {
    demo,
    store,
    limits,
    blocklist: parseBlocklist(env.BLOCKED_DOMAINS),
    now: () => new Date(),
    randomId: randomSlugId,
    schedule: (task) => after(task),
    run: demo
      ? demoRunner(limits, logger)
      : (request, onProgress) =>
          runWrapped(request, { olostep, llm, logger, now: () => new Date() }, limits, onProgress),
    logger,
    limiter,
    ipSalt: env.IP_HASH_SALT ?? 'startup-wrapped-dev-salt',
    adminSecret: env.ADMIN_SECRET ?? null,
  };
}

const globalForServices = globalThis as unknown as { __wrappedServices?: AppServices };

/** One instance per process (kept across hot reloads in development). */
export function services(): AppServices {
  globalForServices.__wrappedServices ??= build();
  return globalForServices.__wrappedServices;
}
