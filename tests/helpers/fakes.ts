/** Small fakes shared by unit tests: an HTTP layer, an LLM, and a step context. */
import type { z } from 'zod';
import { DEFAULT_LIMITS, type Limits } from '../../lib/config/limits';
import type { LlmError, LlmProvider, LlmRequest } from '../../lib/llm/types';
import { silentLogger } from '../../lib/log/logger';
import { createOlostepClient, type FetchLike, type OlostepClient } from '../../lib/olostep/client';
import { UsageLedger, type StepContext } from '../../lib/pipeline/context';
import { err, ok } from '../../lib/result';
import type { StartupSite } from '../../lib/validation/url';

export interface FakeCall {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: unknown;
}

export type FakeReply =
  { status?: number; body?: unknown; text?: string; headers?: Record<string, string> } | Error;
export type FakeRoute = (call: FakeCall) => FakeReply | Promise<FakeReply>;

/** A fetch that answers from `route` and records every call. */
export function fakeFetch(route: FakeRoute): { fetch: FetchLike; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const fetch: FetchLike = async (url, init) => {
    init.signal?.throwIfAborted();
    const call: FakeCall = {
      method: init.method ?? 'GET',
      url: new URL(url),
      headers: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>)),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const reply = await route(call);
    if (reply instanceof Error) throw reply;
    const text = reply.text ?? JSON.stringify(reply.body ?? {});
    return new Response(text, { status: reply.status ?? 200, headers: reply.headers });
  };
  return { fetch, calls };
}

/** Routes by `METHOD /path` (path without /v1). Unrouted calls get a 404. */
export function routes(table: Record<string, FakeRoute | FakeReply>): FakeRoute {
  return (call) => {
    const key = `${call.method} ${call.url.pathname.replace(/^\/v1/, '')}`;
    const handler = table[key];
    if (!handler) return { status: 404, body: { title: `unrouted ${key}` } };
    return typeof handler === 'function' ? handler(call) : handler;
  };
}

export function testClient(route: FakeRoute): { client: OlostepClient; calls: FakeCall[]; sleeps: number[] } {
  const { fetch, calls } = fakeFetch(route);
  const sleeps: number[] = [];
  const client = createOlostepClient({
    apiKey: 'test-key',
    fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { client, calls, sleeps };
}

type Handler = (request: LlmRequest<unknown>) => unknown | LlmError;

/** An LLM that answers each task from `handlers`; outputs are validated against the request schema. */
export function fakeLlm(
  handlers: Record<string, Handler | Handler[]>,
): LlmProvider & { requests: LlmRequest<unknown>[] } {
  const requests: LlmRequest<unknown>[] = [];
  const counters = new Map<string, number>();
  return {
    name: 'fake',
    model: 'claude-haiku-5-5',
    requests,
    async generate<T>(request: LlmRequest<T>) {
      requests.push(request as LlmRequest<unknown>);
      const entry = handlers[request.task];
      if (!entry) return err({ kind: 'api' as const, message: `no handler for ${request.task}` });
      const index = counters.get(request.task) ?? 0;
      counters.set(request.task, index + 1);
      const handler = Array.isArray(entry) ? (entry[Math.min(index, entry.length - 1)] as Handler) : entry;
      const output = handler(request as LlmRequest<unknown>);
      if (output && typeof output === 'object' && 'kind' in output && 'message' in output)
        return err(output as LlmError);
      const parsed = (request.schema as z.ZodType<T>).safeParse(output);
      if (!parsed.success) return err({ kind: 'invalid_output' as const, message: parsed.error.message });
      return ok({
        data: parsed.data,
        model: 'claude-haiku-5-5',
        usage: { inputTokens: 100, outputTokens: 20 },
      });
    },
  };
}

export const TEST_SITE: StartupSite = {
  url: 'https://acme.dev',
  hostname: 'acme.dev',
  domain: 'acme.dev',
  label: 'acme',
};

export function makeCtx(
  overrides: {
    olostep?: OlostepClient;
    llm?: LlmProvider;
    limits?: Partial<Limits>;
    signal?: AbortSignal;
    site?: StartupSite;
  } = {},
): StepContext {
  const olostep = overrides.olostep ?? testClient(() => ({ status: 404 })).client;
  return {
    deps: {
      olostep,
      llm: overrides.llm ?? fakeLlm({}),
      logger: silentLogger,
      now: () => new Date('2026-12-01T12:00:00Z'),
    },
    limits: { ...DEFAULT_LIMITS, ...overrides.limits },
    site: overrides.site ?? TEST_SITE,
    year: 2026,
    signal: overrides.signal ?? new AbortController().signal,
    ledger: new UsageLedger(),
    logger: silentLogger,
  };
}
