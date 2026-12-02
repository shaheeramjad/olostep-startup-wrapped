/**
 * Olostep shared defaults, the same numbers every first-party integration uses
 * (see CONVENTIONS.md). Reuse these; do not invent new limits.
 */

export const API_BASE_URL = 'https://api.olostep.com/v1';

/** Max characters of page content kept per page. Hosted full-text URLs are kept as well. */
export const DEFAULT_MAX_CHARACTERS = 20_000;

/** Pages (or items) fetched per listing call. */
export const DEFAULT_PAGES_PER_CALL = 20;
export const MAX_PAGES_PER_CALL = 100;

/** How long to wait for a crawl or batch, and how often to check. */
export const DEFAULT_JOB_TIMEOUT_SECONDS = 300;
export const JOB_POLL_SECONDS = 5;

export const MAX_BATCH_URLS = 100_000;

export const SEARCH_LIMIT_MIN = 1;
export const SEARCH_LIMIT_MAX = 25;
export const DEFAULT_SEARCH_LIMIT = 5;

/** Retry rule: only these statuses (plus network failures), 2 retries, waiting 1 s then 2 s. */
export const RETRY_STATUSES: ReadonlySet<number> = new Set([429, 502, 503, 504]);
export const MAX_RETRIES = 2;
export const RETRY_BASE_DELAY_MS = 1_000;

/** Per-request timeout. AI-engine parser scrapes take 45-110 s, so they pass a longer one. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;

/** Longest error message we surface. */
export const MAX_ERROR_MESSAGE_LENGTH = 300;
