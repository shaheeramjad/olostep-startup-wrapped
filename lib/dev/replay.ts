/**
 * Replays recorded Olostep exchanges and LLM outputs (tests/fixtures/recorded/<domain>/) so the
 * real pipeline runs against real responses with no network and no credits. Used by the contract
 * tests, `npm run wrapped:replay`, and the app's demo mode (WRAPPED_DEMO=1).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LlmProvider } from '../llm/types';
import type { FetchLike } from '../olostep/client';
import { err, ok } from '../result';
import type { RecordedExchange, RecordedLlmCall } from './recording';

export interface Recording {
  domain: string;
  meta: { url: string; recordedAt: string; limits: Record<string, unknown> };
  exchanges: RecordedExchange[];
  llm: RecordedLlmCall[];
}

export const RECORDED_DIR = join(process.cwd(), 'tests', 'fixtures', 'recorded');

export function loadRecording(domain: string): Recording {
  const read = <T>(file: string): T =>
    JSON.parse(readFileSync(join(RECORDED_DIR, domain, file), 'utf8')) as T;
  return { domain, meta: read('meta.json'), exchanges: read('olostep.json'), llm: read('llm.json') };
}

/** What identifies a request: the scraped/mapped/crawled URL, the search query, or the query string. */
function requestKey(method: string, path: string, body: unknown, query: Record<string, string>): string {
  const b = (body ?? {}) as Record<string, unknown>;
  const target = b.url_to_scrape ?? b.url ?? b.start_url ?? b.query ?? '';
  const q = Object.keys(query)
    .sort()
    .map((k) => `${k}=${query[k]}`)
    .join('&');
  return `${method} ${path} ${String(target)} ${q}`;
}

/**
 * A fetch that answers each request with the recorded response for the same key, in recorded
 * order (the last one repeats, e.g. crawl status polls). Unknown requests get a 404 and are listed
 * in `misses`, so a test can assert the pipeline asked for nothing new.
 */
export function replayFetch(
  exchanges: readonly RecordedExchange[],
  /** Simulated latency per request, so demo progress looks like a real run. */
  latencyMs: (method: string, path: string, body: unknown) => number = () => 0,
): {
  fetch: FetchLike;
  misses: string[];
  calls: string[];
} {
  const queues = new Map<string, RecordedExchange[]>();
  for (const exchange of exchanges) {
    const key = requestKey(exchange.method, exchange.path, exchange.requestBody, exchange.query);
    queues.set(key, [...(queues.get(key) ?? []), exchange]);
  }
  const misses: string[] = [];
  const calls: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    init.signal?.throwIfAborted();
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v1/, '');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    const key = requestKey(init.method ?? 'GET', path, body, Object.fromEntries(parsed.searchParams));
    calls.push(key);
    const delay = latencyMs(init.method ?? 'GET', path, body);
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    const queue = queues.get(key);
    const next = queue && queue.length > 1 ? queue.shift() : queue?.[0];
    if (!next) {
      misses.push(key);
      return new Response(JSON.stringify({ title: 'not recorded' }), { status: 404 });
    }
    const text =
      typeof next.responseBody === 'string' ? next.responseBody : JSON.stringify(next.responseBody);
    return new Response(text, { status: next.status });
  };
  return { fetch, misses, calls };
}

/** An LLM that returns the recorded output for each task, in recorded order. */
export function replayLlm(calls: readonly RecordedLlmCall[], model = 'claude-haiku-5-5'): LlmProvider {
  const queues = new Map<string, RecordedLlmCall[]>();
  for (const call of calls) queues.set(call.task, [...(queues.get(call.task) ?? []), call]);
  return {
    name: 'replay',
    model,
    async generate(request) {
      const queue = queues.get(request.task);
      const next = queue && queue.length > 1 ? queue.shift() : queue?.[0];
      if (!next) return err({ kind: 'api', message: `no recorded output for ${request.task}` });
      if (!next.ok) return err(next.output as { kind: 'api'; message: string });
      const parsed = request.schema.safeParse(next.output);
      if (!parsed.success)
        return err({ kind: 'invalid_output', message: 'recorded output no longer matches the schema' });
      return ok({ data: parsed.data, model, usage: next.usage ?? { inputTokens: 0, outputTokens: 0 } });
    },
  };
}
