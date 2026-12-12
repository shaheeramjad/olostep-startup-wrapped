import type { RunErrorKind } from '../pipeline/run';
import type { StepName, StepState, Wrapped } from '../pipeline/types';

/**
 * Everything we keep about one Wrapped, from the moment it starts. The slug is also the job id:
 * results are public, so the progress endpoint does not need a separate secret.
 */
export interface WrappedRecord {
  slug: string;
  domain: string;
  url: string;
  status: 'running' | 'complete' | 'failed';
  createdAt: string;
  updatedAt: string;
  /** Latest state of each step, for the progress screen. */
  steps: Partial<Record<StepName, StepState>>;
  /** What the founder typed (display only). */
  input: { name?: string; handle?: string };
  wrapped?: Wrapped;
  error?: { kind: RunErrorKind; message: string };
}

/**
 * A request for the share reward (lib/claims/reward.ts). The email is the claimer's Olostep account,
 * kept only so the team can add the credits; it is never shown publicly or logged.
 */
export interface ShareClaim {
  id: string;
  /** The Wrapped that was shared. */
  slug: string;
  domain: string;
  email: string;
  /** Link to the post on X or LinkedIn. */
  postUrl: string;
  createdAt: string;
  status: 'pending' | 'granted' | 'rejected';
  /** When the status last changed from pending. */
  reviewedAt?: string;
}

/**
 * Storage for records, the per-domain cache pointer and locks. Implementations: in-memory (local
 * development and tests) and Upstash Redis (production, ADR 0004).
 */
export interface Store {
  getRecord(slug: string): Promise<WrappedRecord | null>;
  putRecord(record: WrappedRecord, ttlSeconds: number): Promise<void>;
  /** The latest Wrapped for a domain, while it is fresh enough to reuse. */
  getLatestSlug(domain: string): Promise<string | null>;
  setLatestSlug(domain: string, slug: string, ttlSeconds: number): Promise<void>;
  clearLatestSlug(domain: string): Promise<void>;
  /** Takes a lock if free; false if someone holds it. Locks expire after `ttlSeconds`. */
  acquireLock(key: string, ttlSeconds: number): Promise<boolean>;
  releaseLock(key: string): Promise<void>;
  /**
   * Atomically adds `by` (may be negative) to an integer counter and returns the new value. The
   * counter expires `ttlSeconds` after it was first created. Used for the daily cap and usage totals.
   */
  increment(key: string, by: number, ttlSeconds: number): Promise<number>;
  /** Current values (0 for missing counters), in the order of `keys`. */
  getCounters(keys: readonly string[]): Promise<number[]>;
  /**
   * Sets `member`'s score on a leaderboard (replacing an earlier one). The board expires
   * `ttlSeconds` after the latest write. Used to compare a startup with the others we've wrapped.
   */
  setScore(board: string, member: string, score: number, ttlSeconds: number): Promise<void>;
  /** How many members score strictly below `score`, and how many there are in all. */
  rankScore(board: string, score: number): Promise<{ below: number; total: number }>;
  /** The `count` highest scores, highest first. */
  topScores(board: string, count: number): Promise<{ member: string; score: number }[]>;
  /** Which Wrapped a board entry links to (kept as long as the board). */
  setBoardSlug(board: string, member: string, slug: string, ttlSeconds: number): Promise<void>;
  /** The linked slugs, null where none was kept, in the order of `members`. */
  getBoardSlugs(board: string, members: readonly string[]): Promise<(string | null)[]>;
  /** Saves a claim; a new id is also added to the list of claims, in the order received. */
  putClaim(claim: ShareClaim, ttlSeconds: number): Promise<void>;
  getClaim(id: string): Promise<ShareClaim | null>;
  /** Every stored claim, oldest first. */
  listClaims(): Promise<ShareClaim[]>;
  /** For /api/health: which implementation is running. */
  readonly kind: 'memory' | 'upstash';
}
