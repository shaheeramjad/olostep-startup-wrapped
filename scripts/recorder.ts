/**
 * Records real Olostep exchanges for contract-test fixtures. The Authorization header is never
 * written. GEO parser output carries a large `raw_response` field we never read; it is dropped
 * to keep fixtures small (noted in tests/fixtures/README.md).
 */
import type { LlmProvider } from '../lib/llm/types';
import type { FetchLike } from '../lib/olostep/client';
import { isTranslatedPath } from '../lib/pipeline/parse/urls';

export interface RecordedExchange {
  method: string;
  path: string;
  query: Record<string, string>;
  requestBody: unknown;
  status: number;
  responseBody: unknown;
}

function slimResponse(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body;
  const record = body as { result?: { json_content?: unknown } };
  const json = record.result?.json_content;
  if (typeof json !== 'string') return body;
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    delete parsed.raw_response;
    return { ...record, result: { ...record.result, json_content: JSON.stringify(parsed) } };
  } catch {
    return body;
  }
}

/**
 * Large sitemaps (one was 14 MB) are slimmed for fixtures: `hreflang` alternate links and translated
 * URLs are removed. The pipeline reads neither (it skips translations), so results are unchanged.
 */
export function slimSitemap(text: string): string {
  if (!text.includes('<url>')) return text;
  return text.replace(/[ \t]*<xhtml:link[^>]*\/>\s*/g, '').replace(/<url>[\s\S]*?<\/url>\s*/g, (block) => {
    const loc = /<loc>([^<]*)<\/loc>/.exec(block)?.[1] ?? '';
    return isTranslatedPath(loc) ? '' : block;
  });
}

export function recordingFetch(inner: FetchLike, sink: RecordedExchange[]): FetchLike {
  return async (url, init) => {
    const response = await inner(url, init);
    const text = await response.clone().text();
    // Some Olostep errors include the account's team id; fixtures are committed, so it is replaced.
    const scrubbed = slimSitemap(text.replace(/team_[A-Za-z0-9]+/g, 'team_REDACTED'));
    let responseBody: unknown = scrubbed;
    try {
      responseBody = slimResponse(JSON.parse(scrubbed));
    } catch {
      // keep text
    }
    const parsed = new URL(url);
    sink.push({
      method: init.method ?? 'GET',
      path: parsed.pathname.replace(/^\/v1/, ''),
      query: Object.fromEntries(parsed.searchParams),
      requestBody: typeof init.body === 'string' ? JSON.parse(init.body) : null,
      status: response.status,
      responseBody,
    });
    return response;
  };
}

export interface RecordedLlmCall {
  task: string;
  ok: boolean;
  /** The structured output (or the error), never the prompt: prompts carry whole pages. */
  output: unknown;
  usage?: { inputTokens: number; outputTokens: number };
}

/** Wraps an LLM provider and records each call's task and output for contract tests. */
export function recordingLlm(inner: LlmProvider, sink: RecordedLlmCall[]): LlmProvider {
  return {
    name: inner.name,
    model: inner.model,
    async generate(request) {
      const result = await inner.generate(request);
      sink.push(
        result.ok
          ? { task: request.task, ok: true, output: result.value.data, usage: result.value.usage }
          : { task: request.task, ok: false, output: result.error },
      );
      return result;
    },
  };
}
