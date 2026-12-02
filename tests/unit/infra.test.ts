import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { describe, expect, test } from 'vitest';
import { loadEnv } from '../../lib/config/env';
import { DEFAULT_LIMITS, loadLimits } from '../../lib/config/limits';
import { createClaudeProvider, MISSING_ANTHROPIC_KEY_MESSAGE } from '../../lib/llm/claude';
import { estimateLlmCostUsd } from '../../lib/llm/pricing';
import { createLogger, redact, silentLogger } from '../../lib/log/logger';
import { DEFAULT_MAX_CHARACTERS, MAX_PAGES_PER_CALL, SEARCH_LIMIT_MAX } from '../../lib/olostep/defaults';
import { OlostepAuthError, OlostepTemporaryError } from '../../lib/olostep/errors';
import { mapLimit } from '../../lib/pipeline/concurrency';
import { DOCUMENTED_CREDITS, UsageLedger } from '../../lib/pipeline/context';
import { isFatalOlostepError, toStepFailure } from '../../lib/pipeline/failures';

describe('limits', () => {
  test('defaults match the plan and stay inside Olostep’s shared limits', () => {
    expect(DEFAULT_LIMITS).toMatchObject({
      maxPages: 50,
      aiEngines: ['chatgpt', 'gemini'],
      searchQueries: 2,
      aiQuestionsPerEngine: 3,
      deadlineSeconds: 240,
      dailyNewWrapped: 100,
      perIpPerHour: 3,
      cacheDays: 7,
      retentionDays: 90,
    });
    expect(DEFAULT_LIMITS.maxPages).toBeLessThanOrEqual(MAX_PAGES_PER_CALL);
    expect(DEFAULT_LIMITS.searchResults).toBeLessThanOrEqual(SEARCH_LIMIT_MAX);
    expect(DEFAULT_LIMITS.maxCharsPerPage).toBeLessThanOrEqual(DEFAULT_MAX_CHARACTERS);
  });

  test('env overrides, blanks ignored, invalid values named', () => {
    expect(
      loadLimits({
        WRAPPED_MAX_PAGES: '30',
        WRAPPED_AI_ENGINES: 'ChatGPT, perplexity',
        WRAPPED_SEARCH_QUERIES: ' ',
      }),
    ).toMatchObject({
      maxPages: 30,
      aiEngines: ['chatgpt', 'perplexity'],
      searchQueries: 2,
    });
    expect(() => loadLimits({ WRAPPED_MAX_PAGES: '500' })).toThrow(/^Invalid WRAPPED_MAX_PAGES/);
    expect(() => loadLimits({ WRAPPED_AI_ENGINES: 'bard' })).toThrow(/^Invalid WRAPPED_AI_ENGINES/);
  });
});

describe('env', () => {
  test('defaults and validation', () => {
    expect(loadEnv({})).toMatchObject({ LLM_MODEL: 'claude-haiku-5-5', LOG_LEVEL: 'info' });
    expect(loadEnv({ OLOSTEP_API_BASE_URL: '', LLM_MODEL: '' })).toMatchObject({
      LLM_MODEL: 'claude-haiku-5-5',
    });
    expect(() => loadEnv({ OLOSTEP_API_BASE_URL: 'not a url' })).toThrow(/OLOSTEP_API_BASE_URL/);
  });
});

describe('logger', () => {
  test('one JSON object per line, base fields kept, secrets redacted, level respected', () => {
    const lines: string[] = [];
    const logger = createLogger(
      { jobId: 'j1' },
      { level: 'info', write: (line) => lines.push(line), now: () => new Date('2026-12-01T00:00:00Z') },
    );
    logger.debug('hidden');
    logger.child({ step: 'crawl' }).info('done', {
      apiKey: 'secret',
      authorization: 'Bearer x',
      ip: '1.2.3.4',
      durationMs: 5,
      skip: undefined,
    });
    logger.error('boom');
    expect(lines.map((l) => JSON.parse(l))).toEqual([
      {
        time: '2026-12-01T00:00:00.000Z',
        level: 'info',
        msg: 'done',
        jobId: 'j1',
        step: 'crawl',
        apiKey: '[redacted]',
        authorization: '[redacted]',
        ip: '[redacted]',
        durationMs: 5,
      },
      { time: '2026-12-01T00:00:00.000Z', level: 'error', msg: 'boom', jobId: 'j1' },
    ]);
    expect(redact({ token: 't', ok: 1 })).toEqual({ token: '[redacted]', ok: 1 });
    expect(silentLogger.child({}).info('x')).toBeUndefined();
  });
});

test('mapLimit keeps order and never exceeds the limit', async () => {
  let active = 0;
  let peak = 0;
  const out = await mapLimit([5, 1, 3, 2], 2, async (n) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, n));
    active--;
    return n * 10;
  });
  expect(out).toEqual([50, 10, 30, 20]);
  expect(peak).toBe(2);
  expect(await mapLimit([], 3, async () => 1)).toEqual([]);
});

describe('usage ledger', () => {
  test('reported credits are exact; documented prices are marked estimated', () => {
    const ledger = new UsageLedger();
    ledger.addCredits('homepage', 'POST /v1/scrapes', 1, 1);
    ledger.addCredits('discover', 'POST /v1/maps', undefined, DOCUMENTED_CREDITS.map(1086));
    ledger.addLlm('roast', {
      model: 'claude-haiku-5-5',
      usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
    });
    ledger.addLlm('roast', { model: 'unknown', usage: { inputTokens: 1, outputTokens: 1 } });
    expect(ledger.creditsTotal).toBe(3);
    expect(ledger.creditsEstimated).toBe(true);
    expect(ledger.llmCostUsd).toBeCloseTo(0.6);
    expect(DOCUMENTED_CREDITS.map(1000)).toBe(1);
    expect(DOCUMENTED_CREDITS.map(1001)).toBe(2);
    expect(estimateLlmCostUsd('claude-sonnet-5-5', { inputTokens: 1_000_000, outputTokens: 0 })).toBe(2);
  });
});

describe('failures', () => {
  test('auth and credits are fatal; a deadline is reported as timed out', () => {
    expect(isFatalOlostepError(new OlostepAuthError('x'))).toBe(true);
    expect(isFatalOlostepError(new OlostepTemporaryError('x'))).toBe(false);
    expect(isFatalOlostepError(new Error('x'))).toBe(false);
    const aborted = AbortSignal.abort();
    expect(toStepFailure('crawl', new Error('x'), aborted)).toMatchObject({ state: 'timed_out' });
    expect(
      toStepFailure('crawl', new OlostepTemporaryError('HTTP 504', 504), new AbortController().signal),
    ).toMatchObject({
      state: 'failed',
      detail: 'temporary 504: HTTP 504',
    });
    expect(toStepFailure('crawl', 'weird', new AbortController().signal).detail).toBe('weird');
  });
});

describe('Claude provider', () => {
  const schema = z.object({ answer: z.string() });
  type ParseResult = {
    stop_reason: string;
    parsed_output: unknown;
    usage: { input_tokens: number; output_tokens: number };
  };
  const client = (respond: () => Promise<ParseResult>) => {
    const requests: Record<string, unknown>[] = [];
    return {
      requests,
      client: {
        messages: { parse: async (body: Record<string, unknown>) => (requests.push(body), respond()) },
      } as unknown as Pick<Anthropic, 'messages'>,
    };
  };
  const request = { task: 't', system: 's', prompt: 'p', schema, maxTokens: 100 };

  test('missing key is a config error, without calling the API', async () => {
    await expect(createClaudeProvider({}).generate(request)).resolves.toEqual({
      ok: false,
      error: { kind: 'config', message: MISSING_ANTHROPIC_KEY_MESSAGE },
    });
  });

  test('structured output, usage, Haiku without thinking at effort low', async () => {
    const fake = client(async () => ({
      stop_reason: 'end_turn',
      parsed_output: { answer: '42' },
      usage: { input_tokens: 10, output_tokens: 2 },
    }));
    const result = await createClaudeProvider({ client: fake.client }).generate(request);
    expect(result).toEqual({
      ok: true,
      value: {
        data: { answer: '42' },
        model: 'claude-haiku-5-5',
        usage: { inputTokens: 10, outputTokens: 2 },
      },
    });
    expect(fake.requests[0]).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: 100,
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
    });
    const opus = client(async () => ({
      stop_reason: 'end_turn',
      parsed_output: { answer: '1' },
      usage: { input_tokens: 1, output_tokens: 1 },
    }));
    await createClaudeProvider({ client: opus.client, model: 'claude-opus-5-5' }).generate(request);
    expect(opus.requests[0]).not.toHaveProperty('thinking');
  });

  test.each([
    ['refusal', { stop_reason: 'refusal', parsed_output: null }],
    ['truncated', { stop_reason: 'max_tokens', parsed_output: null }],
    ['invalid_output', { stop_reason: 'end_turn', parsed_output: { wrong: 1 } }],
  ])('%s', async (kind, response) => {
    const fake = client(async () => ({ ...response, usage: { input_tokens: 1, output_tokens: 1 } }));
    await expect(createClaudeProvider({ client: fake.client }).generate(request)).resolves.toMatchObject({
      ok: false,
      error: { kind },
    });
  });

  test('SDK errors map to error kinds', async () => {
    const headers = new Headers();
    const cases: [unknown, string][] = [
      [new Anthropic.RateLimitError(429, undefined, 'slow', headers), 'rate_limit'],
      [new Anthropic.APIConnectionError({ message: 'down' }), 'network'],
      [new Anthropic.InternalServerError(500, undefined, 'boom', headers), 'api'],
      [new Error('weird'), 'api'],
    ];
    for (const [error, kind] of cases) {
      const fake = client(async () => {
        throw error;
      });
      await expect(createClaudeProvider({ client: fake.client }).generate(request)).resolves.toMatchObject({
        ok: false,
        error: { kind },
      });
    }
  });
});
