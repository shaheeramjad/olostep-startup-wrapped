/**
 * The one place that talks HTTP to Olostep (https://docs.olostep.com).
 *
 * House rules: key from the argument, then OLOSTEP_API_KEY, checked before any
 * network call; exact error messages; retries only on 429/502/503/504 and network failures,
 * 2 retries waiting 1 s then 2 s; a timeout on every call; User-Agent from package.json.
 * `fetch` and `sleep` are injected so tests run against a fake HTTP layer.
 */
import type { z } from 'zod';
import pkg from '../../package.json' with { type: 'json' };
import type { Logger } from '../log/logger';
import { silentLogger } from '../log/logger';
import {
  API_BASE_URL,
  DEFAULT_JOB_TIMEOUT_SECONDS,
  DEFAULT_REQUEST_TIMEOUT_MS,
  JOB_POLL_SECONDS,
  MAX_RETRIES,
  RETRY_BASE_DELAY_MS,
  RETRY_STATUSES,
} from './defaults';
import {
  MISSING_KEY_MESSAGE,
  OlostepAuthError,
  OlostepNetworkError,
  OlostepPermanentError,
  errorForStatus,
} from './errors';
import {
  batchInfoSchema,
  batchItemsSchema,
  crawlInfoSchema,
  crawlPagesSchema,
  mapResponseSchema,
  retrieveResponseSchema,
  scrapeResponseSchema,
  searchResponseSchema,
  type BatchInfo,
  type BatchItems,
  type CrawlInfo,
  type CrawlPages,
  type MapResponse,
  type RetrieveResponse,
  type ScrapeResponse,
  type SearchResponse,
} from './schemas';

export const USER_AGENT = `olostep-startup-wrapped/${pkg.version}`;

/** Where Olostep hosts large results (observed 2026-12-02: olostep-storage.s3.us-east-1.amazonaws.com). */
const HOSTED_CONTENT_HOST = /^olostep-storage\.s3\.[a-z0-9-]+\.amazonaws\.com$/;
const DEFAULT_MAX_HOSTED_BYTES = 25 * 1024 * 1024;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

export interface OlostepClientOptions {
  /** Takes precedence over OLOSTEP_API_KEY. */
  apiKey?: string;
  /** Defaults to OLOSTEP_API_BASE_URL, then https://api.olostep.com/v1. */
  baseUrl?: string;
  fetch?: FetchLike;
  sleep?: Sleep;
  /** Where OLOSTEP_* variables are read from. Defaults to process.env. */
  env?: Readonly<Record<string, string | undefined>>;
  /** Default per-request timeout. */
  timeoutMs?: number;
  logger?: Logger;
}

export interface CallOptions {
  timeoutMs?: number;
  /** Cancels the call (and any retry wait), e.g. when the Wrapped deadline passes. */
  signal?: AbortSignal;
}

type Format = 'markdown' | 'html' | 'json' | 'text';

export interface ScrapeInput {
  url: string;
  formats: Format[];
  /** Parser id, e.g. `@olostep/chatgpt-results`. Adds structured JSON to the result. */
  parser?: string;
  country?: string;
}

export interface MapInput {
  url: string;
  includeSubdomain?: boolean;
  includeUrls?: string[];
  excludeUrls?: string[];
  searchQuery?: string;
  topN?: number;
}

export interface CrawlInput {
  startUrl: string;
  maxPages: number;
  maxDepth?: number;
  includeUrls?: string[];
  excludeUrls?: string[];
  searchQuery?: string;
  /** Olostep ends the crawl after this many seconds and keeps the pages done so far. */
  timeoutSeconds?: number;
}

export interface SearchInput {
  query: string;
  limit: number;
  includeDomains?: string[];
  excludeDomains?: string[];
}

export interface WaitOptions extends CallOptions {
  /** Total time to wait. Default 300 s (house default). */
  maxWaitMs?: number;
  /** Time between checks. Default 5 s (house default). */
  pollMs?: number;
}

export interface BatchInput {
  /** One item per URL; `customId` comes back on the item so results can be matched up. */
  items: { url: string; customId: string }[];
  /** Parser id, e.g. `@olostep/gemini-results`. */
  parser?: string;
  country?: string;
}

export interface BatchWaitResult {
  info: BatchInfo;
  /** True when we stopped waiting before the batch said `completed`. */
  timedOut: boolean;
}

export interface CrawlWaitResult {
  info: CrawlInfo;
  /** True when we stopped waiting before the crawl said `completed`. */
  timedOut: boolean;
}

export interface OlostepClient {
  readonly scrapes: { create(input: ScrapeInput, options?: CallOptions): Promise<ScrapeResponse> };
  readonly maps: { create(input: MapInput, options?: CallOptions): Promise<MapResponse> };
  readonly crawls: {
    create(input: CrawlInput, options?: CallOptions): Promise<CrawlInfo>;
    get(id: string, options?: CallOptions): Promise<CrawlInfo>;
    pages(id: string, page?: { cursor?: number; limit?: number }, options?: CallOptions): Promise<CrawlPages>;
    waitTillDone(id: string, options?: WaitOptions): Promise<CrawlWaitResult>;
  };
  readonly batches: {
    create(input: BatchInput, options?: CallOptions): Promise<BatchInfo>;
    get(id: string, options?: CallOptions): Promise<BatchInfo>;
    items(id: string, options?: CallOptions): Promise<BatchItems>;
    waitTillDone(id: string, options?: WaitOptions): Promise<BatchWaitResult>;
  };
  readonly searches: { create(input: SearchInput, options?: CallOptions): Promise<SearchResponse> };
  /**
   * Downloads content Olostep stored for us when a response was too large to inline
   * (`size_exceeded` + `*_hosted_url`). Only Olostep's storage host is allowed, and the API key
   * is never sent there.
   */
  hosted(url: string, options?: CallOptions & { maxBytes?: number }): Promise<string>;
  retrieve(retrieveId: string, formats: Format[], options?: CallOptions): Promise<RetrieveResponse>;
}

/** Waits `ms`, or rejects early if the signal aborts. */
export const defaultSleep: Sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

/** Drops undefined, null, empty strings and empty arrays so the API applies its own defaults. */
function clean(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body).filter(
      ([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0),
    ),
  );
}

function describeFailure(error: unknown): string {
  if (error instanceof Error) return error.name === 'TimeoutError' ? 'timed out' : error.message;
  return String(error);
}

export function createOlostepClient(options: OlostepClientOptions = {}): OlostepClient {
  const env = options.env ?? process.env;
  const fetchImpl: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const sleep = options.sleep ?? defaultSleep;
  const baseUrl = (options.baseUrl ?? (env.OLOSTEP_API_BASE_URL?.trim() || API_BASE_URL)).replace(/\/+$/, '');
  const defaultTimeout = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const logger = options.logger ?? silentLogger;

  // Resolved per call, so a missing key fails at the first request, before any network I/O,
  // and building the client at import time never throws.
  const apiKey = (): string => {
    const key = options.apiKey?.trim() || env.OLOSTEP_API_KEY?.trim();
    if (!key) throw new OlostepAuthError(MISSING_KEY_MESSAGE);
    return key;
  };

  async function request<S extends z.ZodType>(
    method: 'GET' | 'POST',
    path: string,
    schema: S,
    init: CallOptions & {
      body?: Record<string, unknown>;
      query?: Record<string, string | number | undefined>;
    } = {},
  ): Promise<z.infer<S>> {
    const key = apiKey();
    const url = new URL(`${baseUrl}${path}`);
    for (const [name, value] of Object.entries(init.query ?? {})) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${key}`,
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    };
    if (init.body) headers['Content-Type'] = 'application/json';
    const timeoutMs = init.timeoutMs ?? defaultTimeout;

    for (let attempt = 0; ; attempt++) {
      if (init.signal?.aborted) {
        throw new OlostepNetworkError(`Request cancelled before ${method} ${path} could finish.`);
      }
      const signals = [AbortSignal.timeout(timeoutMs), ...(init.signal ? [init.signal] : [])];
      const started = Date.now();
      let response: Response;
      let text: string;
      try {
        response = await fetchImpl(url.toString(), {
          method,
          headers,
          body: init.body ? JSON.stringify(init.body) : undefined,
          signal: AbortSignal.any(signals),
        });
        text = await response.text();
      } catch (error) {
        if (init.signal?.aborted) {
          throw new OlostepNetworkError(`Request cancelled before ${method} ${path} could finish.`);
        }
        const reason = describeFailure(error);
        if (attempt < MAX_RETRIES) {
          logger.warn('olostep network failure, retrying', { method, path, attempt, reason });
          await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt, init.signal);
          continue;
        }
        throw new OlostepNetworkError(`Could not reach Olostep (${method} ${path}): ${reason}`);
      }

      logger.debug('olostep call', {
        method,
        path,
        status: response.status,
        durationMs: Date.now() - started,
      });

      if (RETRY_STATUSES.has(response.status) && attempt < MAX_RETRIES) {
        logger.warn('olostep retryable status, retrying', { method, path, status: response.status, attempt });
        await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt, init.signal);
        continue;
      }

      let body: unknown = text;
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        // Not JSON: keep the raw text for the error message.
      }
      if (!response.ok) throw errorForStatus(response.status, body);

      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        logger.error('olostep response did not match schema', {
          method,
          path,
          issues: parsed.error.issues
            .slice(0, 3)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; '),
        });
        throw new OlostepPermanentError(
          `Olostep returned an unexpected response for ${method} ${path}.`,
          response.status,
        );
      }
      return parsed.data;
    }
  }

  const crawlsGet = (id: string, options?: CallOptions) =>
    request('GET', `/crawls/${encodeURIComponent(id)}`, crawlInfoSchema, options);

  const batchesGet = (id: string, options?: CallOptions) =>
    request('GET', `/batches/${encodeURIComponent(id)}`, batchInfoSchema, options);

  return {
    scrapes: {
      create: (input, options) =>
        request('POST', '/scrapes', scrapeResponseSchema, {
          ...options,
          body: clean({
            url_to_scrape: input.url,
            formats: input.formats,
            parser: input.parser ? { id: input.parser } : undefined,
            country: input.country,
          }),
        }),
    },
    maps: {
      create: (input, options) =>
        request('POST', '/maps', mapResponseSchema, {
          ...options,
          body: clean({
            url: input.url,
            include_subdomain: input.includeSubdomain,
            include_urls: input.includeUrls,
            exclude_urls: input.excludeUrls,
            search_query: input.searchQuery,
            top_n: input.topN,
          }),
        }),
    },
    crawls: {
      create: (input, options) =>
        request('POST', '/crawls', crawlInfoSchema, {
          ...options,
          body: clean({
            start_url: input.startUrl,
            max_pages: input.maxPages,
            max_depth: input.maxDepth,
            include_urls: input.includeUrls,
            exclude_urls: input.excludeUrls,
            search_query: input.searchQuery,
            timeout: input.timeoutSeconds,
          }),
        }),
      get: crawlsGet,
      pages: (id, page = {}, options) =>
        request('GET', `/crawls/${encodeURIComponent(id)}/pages`, crawlPagesSchema, {
          ...options,
          query: { cursor: page.cursor, limit: page.limit },
        }),
      async waitTillDone(id, options = {}) {
        const maxWaitMs = options.maxWaitMs ?? DEFAULT_JOB_TIMEOUT_SECONDS * 1000;
        const pollMs = options.pollMs ?? JOB_POLL_SECONDS * 1000;
        const deadline = Date.now() + maxWaitMs;
        for (;;) {
          const info = await crawlsGet(id, options);
          if (info.status === 'completed' || info.status === 'failed') return { info, timedOut: false };
          if (Date.now() + pollMs > deadline) return { info, timedOut: true };
          await sleep(pollMs, options.signal);
        }
      },
    },
    batches: {
      create: (input, options) =>
        request('POST', '/batches', batchInfoSchema, {
          ...options,
          body: clean({
            items: input.items.map((item) => ({ url: item.url, custom_id: item.customId })),
            parser: input.parser ? { id: input.parser } : undefined,
            country: input.country,
          }),
        }),
      get: batchesGet,
      items: (id, options) =>
        request('GET', `/batches/${encodeURIComponent(id)}/items`, batchItemsSchema, options),
      async waitTillDone(id, options = {}) {
        const maxWaitMs = options.maxWaitMs ?? DEFAULT_JOB_TIMEOUT_SECONDS * 1000;
        const pollMs = options.pollMs ?? JOB_POLL_SECONDS * 1000;
        const deadline = Date.now() + maxWaitMs;
        for (;;) {
          const info = await batchesGet(id, options);
          if (info.status === 'completed' || info.status === 'failed') return { info, timedOut: false };
          if (Date.now() + pollMs > deadline) return { info, timedOut: true };
          await sleep(pollMs, options.signal);
        }
      },
    },
    searches: {
      create: (input, options) =>
        request('POST', '/searches', searchResponseSchema, {
          ...options,
          body: clean({
            query: input.query,
            limit: input.limit,
            include_domains: input.includeDomains,
            exclude_domains: input.excludeDomains,
          }),
        }),
    },
    async hosted(hostedUrl, options = {}) {
      let url: URL;
      try {
        url = new URL(hostedUrl);
      } catch {
        throw new OlostepPermanentError('Olostep returned an invalid hosted content URL.');
      }
      if (url.protocol !== 'https:' || !HOSTED_CONTENT_HOST.test(url.hostname)) {
        throw new OlostepPermanentError(`Refusing hosted content from an unexpected host (${url.hostname}).`);
      }
      const maxBytes = options.maxBytes ?? DEFAULT_MAX_HOSTED_BYTES;
      for (let attempt = 0; ; attempt++) {
        const signals = [
          AbortSignal.timeout(options.timeoutMs ?? defaultTimeout),
          ...(options.signal ? [options.signal] : []),
        ];
        let response: Response;
        try {
          response = await fetchImpl(url.toString(), {
            method: 'GET',
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.any(signals),
          });
        } catch (error) {
          if (options.signal?.aborted)
            throw new OlostepNetworkError('Request cancelled before hosted content could download.');
          if (attempt < MAX_RETRIES) {
            await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt, options.signal);
            continue;
          }
          throw new OlostepNetworkError(`Could not download hosted content: ${describeFailure(error)}`);
        }
        if (RETRY_STATUSES.has(response.status) && attempt < MAX_RETRIES) {
          await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt, options.signal);
          continue;
        }
        if (!response.ok) throw errorForStatus(response.status, await response.text());
        const declared = Number(response.headers.get('content-length') ?? 0);
        if (declared > maxBytes)
          throw new OlostepPermanentError(`Hosted content is too large (${declared} bytes).`);
        const text = await response.text();
        if (text.length > maxBytes)
          throw new OlostepPermanentError(`Hosted content is too large (${text.length} characters).`);
        return text;
      }
    },
    retrieve: (retrieveId, formats, options) =>
      request('GET', '/retrieve', retrieveResponseSchema, {
        ...options,
        query: { retrieve_id: retrieveId, formats: formats.join(',') },
      }),
  };
}
