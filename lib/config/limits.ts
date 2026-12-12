import { z } from 'zod';
import {
  DEFAULT_JOB_TIMEOUT_SECONDS,
  DEFAULT_MAX_CHARACTERS,
  MAX_PAGES_PER_CALL,
  SEARCH_LIMIT_MAX,
  SEARCH_LIMIT_MIN,
} from '../olostep/defaults';

/**
 * Every per-Wrapped cap and abuse limit, in one place. Each one can be overridden by an
 * environment variable, and is checked at load time against Olostep's shared limits.
 */

export const AI_ENGINES = ['chatgpt', 'perplexity', 'gemini'] as const;
export type AiEngine = (typeof AI_ENGINES)[number];

const int = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

export const limitsSchema = z.object({
  /** Pages crawled for content (1 credit each). */
  maxPages: int(1, MAX_PAGES_PER_CALL, 50),
  /** Olostep stops the crawl after this long and keeps what it has. */
  crawlTimeoutSeconds: int(10, DEFAULT_JOB_TIMEOUT_SECONDS, 90),
  /** Child sitemaps read for dates (changelog, blog, …), 1 credit each. */
  maxSitemaps: int(0, 10, 3),
  /** Web searches for mentions (15 credits each) and results kept per search. */
  searchQueries: int(0, 3, 2),
  searchResults: int(SEARCH_LIMIT_MIN, SEARCH_LIMIT_MAX, 10),
  /** Buyer questions asked to each AI engine (one parser scrape each). */
  aiQuestionsPerEngine: int(0, 5, 3),
  /**
   * Engines asked by default: ChatGPT only. Perplexity's parser times out (504 after ~105 s on 18 of
   * 18 calls, 2026-12-02). Gemini's parser is enabled on /v1/batches only, not /v1/scrapes (Olostep,
   * 2026-12-05). We call it through a batch, but a 3-question batch took about 2.5 to 3 minutes
   * (2026-12-05), longer than the AI budget. To try it, set WRAPPED_AI_ENGINES=chatgpt,gemini and
   * WRAPPED_AI_TIMEOUT_SECONDS=200.
   */
  aiEngines: z.array(z.enum(AI_ENGINES)).min(0).default(['chatgpt']),
  /**
   * Total time for one AI-engine answer, retries included. ChatGPT answered in ~45 s;
   * Perplexity returned 504 after ~105 s every time (2026-12-02), so a retry never fits.
   */
  aiTimeoutSeconds: int(30, 200, 120),
  /** Characters kept per crawled page (house default 20,000). */
  maxCharsPerPage: int(1_000, DEFAULT_MAX_CHARACTERS, DEFAULT_MAX_CHARACTERS),
  /**
   * Characters kept from a changelog or blog listing page. Listings are only scanned for dates, and
   * long release notes push most of a year past 20,000: raycast.com/changelog is 65k and
   * zed.dev/releases/stable 78k characters (2026-12-11). Same 1 credit at any length.
   */
  maxCharsPerListing: int(1_000, 500_000, 300_000),
  /** The whole Wrapped finishes within this, with whatever cards are ready. */
  deadlineSeconds: int(60, 290, 240),
  /** Below this much homepage text we stop early instead of spending credits. */
  minHomepageChars: int(0, 5_000, 200),

  /** Abuse and cost controls (enforced in lib/limits/). */
  dailyNewWrapped: int(0, 100_000, 100),
  perIpPerHour: int(0, 1_000, 3),
  cacheDays: int(0, 90, 7),
  /** Wrapped page views counted per visitor IP per day (lib/usage/daily.ts); the rest are ignored. */
  viewsPerIpPerDay: int(0, 10_000, 30),
  retentionDays: int(1, 3_650, 90),
  /**
   * "You shipped more than N% of startups we've wrapped" shows once this many other startups
   * have a count for the year, so a percentage of three is never presented as a ranking.
   */
  compareMinStartups: int(1, 100_000, 25),
  /**
   * The rank goes on share images and share text only from this percentage up: "more than 12% of
   * startups" reads as an anti-brag, so a low rank stays on the page only.
   */
  shareRankMinPercent: int(0, 100, 50),
  /** Startups on the home page's "Top shippers" board (0 hides it). */
  boardSize: int(0, 100, 20),
  /** Share clicks counted per visitor IP per day (lib/usage/daily.ts); the rest are ignored. */
  sharesPerIpPerDay: int(0, 10_000, 30),
});
export type Limits = z.infer<typeof limitsSchema>;

/** Environment variable for each limit. */
const ENV_NAMES: Record<keyof Limits, string> = {
  maxPages: 'WRAPPED_MAX_PAGES',
  crawlTimeoutSeconds: 'WRAPPED_CRAWL_TIMEOUT_SECONDS',
  maxSitemaps: 'WRAPPED_MAX_SITEMAPS',
  searchQueries: 'WRAPPED_SEARCH_QUERIES',
  searchResults: 'WRAPPED_SEARCH_RESULTS',
  aiQuestionsPerEngine: 'WRAPPED_AI_QUESTIONS_PER_ENGINE',
  aiEngines: 'WRAPPED_AI_ENGINES',
  aiTimeoutSeconds: 'WRAPPED_AI_TIMEOUT_SECONDS',
  maxCharsPerPage: 'WRAPPED_MAX_CHARS_PER_PAGE',
  maxCharsPerListing: 'WRAPPED_MAX_CHARS_PER_LISTING',
  deadlineSeconds: 'WRAPPED_DEADLINE_SECONDS',
  minHomepageChars: 'WRAPPED_MIN_HOMEPAGE_CHARS',
  dailyNewWrapped: 'WRAPPED_DAILY_CAP',
  perIpPerHour: 'WRAPPED_PER_IP_PER_HOUR',
  cacheDays: 'WRAPPED_CACHE_DAYS',
  viewsPerIpPerDay: 'WRAPPED_VIEWS_PER_IP_PER_DAY',
  retentionDays: 'WRAPPED_RETENTION_DAYS',
  compareMinStartups: 'WRAPPED_COMPARE_MIN',
  shareRankMinPercent: 'WRAPPED_SHARE_RANK_MIN_PERCENT',
  sharesPerIpPerDay: 'WRAPPED_SHARES_PER_IP_PER_DAY',
  boardSize: 'WRAPPED_BOARD_SIZE',
};

/** Reads limits from the environment; empty variables fall back to the defaults. Throws on invalid values. */
export function loadLimits(env: Readonly<Record<string, string | undefined>> = process.env): Limits {
  const raw: Record<string, unknown> = {};
  for (const [key, name] of Object.entries(ENV_NAMES)) {
    const value = env[name]?.trim();
    if (!value) continue;
    raw[key] =
      key === 'aiEngines'
        ? value
            .split(',')
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean)
        : value;
  }
  const parsed = limitsSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const key = issue?.path[0] as keyof Limits | undefined;
    throw new Error(`Invalid ${key ? ENV_NAMES[key] : 'limit'}: ${issue?.message ?? 'unknown error'}`);
  }
  return parsed.data;
}

export const DEFAULT_LIMITS: Limits = limitsSchema.parse({});
