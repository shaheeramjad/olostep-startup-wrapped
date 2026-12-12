import type { Wrapped } from '../pipeline/types';
import type { Store } from '../store/types';
import { SHARE_CHANNELS, type ShareChannel } from './share';
import { ENTRIES, SOURCES, type Origin, type Source } from './source';

/**
 * Per-day totals for the admin endpoint and the daily cap: Wrapped started, completed and failed,
 * Olostep credits spent, and LLM cost (stored in micro-dollars, since counters are integers).
 * Days are UTC.
 */

const KEEP_SECONDS = 35 * 24 * 60 * 60;
const CAP_KEEP_SECONDS = 2 * 24 * 60 * 60;

export const utcDay = (date: Date) => date.toISOString().slice(0, 10);

const key = (day: string, name: string) => `usage:${day}:${name}`;
export const capKey = (day: string) => `cap:${day}`;

/**
 * Reserves one new Wrapped against today's cap. Returns false (and gives the slot back) when the
 * cap is reached. Increment-then-check keeps it correct when requests race.
 */
export async function reserveDailySlot(store: Store, now: Date, cap: number): Promise<boolean> {
  const day = utcDay(now);
  const used = await store.increment(capKey(day), 1, CAP_KEEP_SECONDS);
  if (used <= cap) return true;
  await store.increment(capKey(day), -1, CAP_KEEP_SECONDS);
  return false;
}

export async function releaseDailySlot(store: Store, now: Date): Promise<void> {
  await store.increment(capKey(utcDay(now)), -1, CAP_KEEP_SECONDS);
}

/** Counts a new Wrapped, and where it came from when known (lib/usage/source.ts). */
export async function recordStarted(store: Store, now: Date, origin?: Origin): Promise<void> {
  const day = utcDay(now);
  await Promise.all([
    store.increment(key(day, 'started'), 1, KEEP_SECONDS),
    ...(origin
      ? [
          store.increment(key(day, `src:${origin.source}`), 1, KEEP_SECONDS),
          store.increment(key(day, `entry:${origin.entry}`), 1, KEEP_SECONDS),
        ]
      : []),
  ]);
}

/**
 * Counts one visit that landed on a Wrapped page, by channel: shows whether a DM or a post was
 * opened even when nobody made a new Wrapped. At most `perIpPerDay` per visitor (salted IP hash),
 * so one person reloading cannot inflate it. Returns whether it was counted.
 */
export async function recordView(
  store: Store,
  now: Date,
  source: Source,
  visitor: { key: string; perIpPerDay: number },
): Promise<boolean> {
  const day = utcDay(now);
  if (visitor.perIpPerDay <= 0) return false;
  const seen = await store.increment(`views:${day}:ip:${visitor.key}`, 1, CAP_KEEP_SECONDS);
  if (seen > visitor.perIpPerDay) return false;
  await store.increment(key(day, `view:${source}`), 1, KEEP_SECONDS);
  return true;
}

/**
 * Counts one share click by channel (X, LinkedIn, copy link, image download...). At most
 * `perIpPerDay` per visitor (salted IP hash). Returns whether it was counted.
 */
export async function recordShare(
  store: Store,
  now: Date,
  channel: ShareChannel,
  visitor: { key: string; perIpPerDay: number },
): Promise<boolean> {
  const day = utcDay(now);
  if (visitor.perIpPerDay <= 0) return false;
  const seen = await store.increment(`shares:${day}:ip:${visitor.key}`, 1, CAP_KEEP_SECONDS);
  if (seen > visitor.perIpPerDay) return false;
  await store.increment(key(day, `share:${channel}`), 1, KEEP_SECONDS);
  return true;
}

export async function recordFinished(
  store: Store,
  now: Date,
  outcome: 'completed' | 'failed',
  usage: { credits: number; llmCostUsd: number },
): Promise<void> {
  const day = utcDay(now);
  await Promise.all([
    store.increment(key(day, outcome), 1, KEEP_SECONDS),
    store.increment(key(day, 'credits'), Math.round(usage.credits), KEEP_SECONDS),
    store.increment(key(day, 'llm_microusd'), Math.round(usage.llmCostUsd * 1_000_000), KEEP_SECONDS),
  ]);
}

export interface DayUsage {
  day: string;
  started: number;
  completed: number;
  failed: number;
  credits: number;
  llmCostUsd: number;
  /** New Wrapped counted against the daily cap. */
  capUsed: number;
  /** New Wrapped by channel (only channels with at least one). */
  sources: Partial<Record<(typeof SOURCES)[number], number>>;
  /** New Wrapped by first page: `receipt` = made after opening someone else's shared Wrapped. */
  entries: Partial<Record<(typeof ENTRIES)[number], number>>;
  /** Visits that landed on a Wrapped page, by channel (opened, whether or not they made one). */
  views: Partial<Record<(typeof SOURCES)[number], number>>;
  /** Share clicks on Wrapped pages, by button. */
  shares: Partial<Record<ShareChannel, number>>;
}

export async function readUsage(store: Store, now: Date, days: number): Promise<DayUsage[]> {
  const list = Array.from({ length: days }, (_, i) => utcDay(new Date(now.getTime() - i * 86_400_000)));
  const names = [
    'started',
    'completed',
    'failed',
    'credits',
    'llm_microusd',
    ...SOURCES.map((s) => `src:${s}`),
    ...ENTRIES.map((e) => `entry:${e}`),
    ...SOURCES.map((s) => `view:${s}`),
    ...SHARE_CHANNELS.map((c) => `share:${c}`),
  ];
  const per = names.length + 1;
  const values = await store.getCounters(
    list.flatMap((day) => [...names.map((n) => key(day, n)), capKey(day)]),
  );
  const nonZero = <K extends string>(keys: readonly K[], counts: number[]) =>
    Object.fromEntries(keys.flatMap((k, i) => ((counts[i] ?? 0) > 0 ? [[k, counts[i]]] : []))) as Partial<
      Record<K, number>
    >;
  const viewsAt = 5 + SOURCES.length + ENTRIES.length;
  const sharesAt = viewsAt + SOURCES.length;
  return list.map((day, i) => {
    const row = values.slice(i * per, i * per + per);
    const [started = 0, completed = 0, failed = 0, credits = 0, micro = 0] = row;
    return {
      day,
      started,
      completed,
      failed,
      credits,
      llmCostUsd: micro / 1_000_000,
      capUsed: row[per - 1] ?? 0,
      sources: nonZero(SOURCES, row.slice(5, 5 + SOURCES.length)),
      entries: nonZero(ENTRIES, row.slice(5 + SOURCES.length, 5 + SOURCES.length + ENTRIES.length)),
      views: nonZero(SOURCES, row.slice(viewsAt, sharesAt)),
      shares: nonZero(SHARE_CHANNELS, row.slice(sharesAt, sharesAt + SHARE_CHANNELS.length)),
    };
  });
}

/** Credits and LLM cost of a finished run, for recordFinished. */
export const usageOf = (wrapped: Pick<Wrapped, 'usage'>) => ({
  credits: wrapped.usage.creditsTotal,
  llmCostUsd: wrapped.usage.llmCostUsd,
});
