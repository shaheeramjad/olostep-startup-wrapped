import { describe, expect, test } from 'vitest';
import pkg from '../../package.json' with { type: 'json' };
import { createOlostepClient, defaultSleep, USER_AGENT } from '../../lib/olostep/client';
import {
  MISSING_KEY_MESSAGE,
  OlostepAuthError,
  OlostepCreditsError,
  OlostepNetworkError,
  OlostepPermanentError,
  OlostepRateLimitError,
  OlostepTemporaryError,
  messageForStatus,
} from '../../lib/olostep/errors';
import { fakeFetch, routes, testClient } from '../helpers/fakes';

const scrapeOk = { id: 'scrape_1', credits_consumed: 1, result: { markdown_content: '# Hi' } };

describe('API key', () => {
  test('missing key fails before any network call, with the exact message', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: scrapeOk }));
    const client = createOlostepClient({ fetch, env: {} });
    await expect(client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] })).rejects.toThrow(
      new OlostepAuthError(MISSING_KEY_MESSAGE),
    );
    expect(MISSING_KEY_MESSAGE).toBe('Olostep API key is missing. Set OLOSTEP_API_KEY or pass apiKey.');
    expect(calls).toHaveLength(0);
  });

  test('a blank key counts as missing (never sends "Bearer undefined")', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: scrapeOk }));
    const client = createOlostepClient({ fetch, apiKey: '  ', env: { OLOSTEP_API_KEY: '' } });
    await expect(
      client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] }),
    ).rejects.toBeInstanceOf(OlostepAuthError);
    expect(calls).toHaveLength(0);
  });

  test('the argument wins over OLOSTEP_API_KEY, which is the fallback', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: scrapeOk }));
    await createOlostepClient({
      fetch,
      apiKey: 'from-arg',
      env: { OLOSTEP_API_KEY: 'from-env' },
    }).scrapes.create({
      url: 'https://a.dev',
      formats: ['markdown'],
    });
    await createOlostepClient({ fetch, env: { OLOSTEP_API_KEY: 'from-env' } }).scrapes.create({
      url: 'https://a.dev',
      formats: ['markdown'],
    });
    expect(calls.map((c) => c.headers.Authorization)).toEqual(['Bearer from-arg', 'Bearer from-env']);
  });
});

describe('requests', () => {
  test('User-Agent carries the version from package.json', async () => {
    const { client, calls } = testClient(() => ({ body: scrapeOk }));
    await client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] });
    expect(USER_AGENT).toBe(`olostep-startup-wrapped/${pkg.version}`);
    expect(calls[0]?.headers['User-Agent']).toBe(USER_AGENT);
  });

  test('base URL: default, then OLOSTEP_API_BASE_URL, then the argument', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: scrapeOk }));
    const make = (options: Parameters<typeof createOlostepClient>[0]) =>
      createOlostepClient({ fetch, apiKey: 'k', ...options }).scrapes.create({
        url: 'https://a.dev',
        formats: ['markdown'],
      });
    await make({ env: {} });
    await make({ env: { OLOSTEP_API_BASE_URL: 'https://staging.example/v1/' } });
    await make({
      env: { OLOSTEP_API_BASE_URL: 'https://staging.example/v1' },
      baseUrl: 'https://arg.example/v1',
    });
    expect(calls.map((c) => c.url.toString())).toEqual([
      'https://api.olostep.com/v1/scrapes',
      'https://staging.example/v1/scrapes',
      'https://arg.example/v1/scrapes',
    ]);
  });

  test('maps snake_case fields and drops empty values', async () => {
    const { client, calls } = testClient(routes({ 'POST /scrapes': { body: scrapeOk } }));
    await client.scrapes.create({
      url: 'https://chatgpt.com/?q=x',
      formats: ['json'],
      parser: '@olostep/chatgpt-results',
      country: '',
    });
    expect(calls[0]?.body).toEqual({
      url_to_scrape: 'https://chatgpt.com/?q=x',
      formats: ['json'],
      parser: { id: '@olostep/chatgpt-results' },
    });
  });

  test('a response that does not match the schema is a permanent error', async () => {
    const { client } = testClient(() => ({ body: { nope: true } }));
    await expect(client.maps.create({ url: 'https://a.dev' })).rejects.toBeInstanceOf(OlostepPermanentError);
  });
});

describe('errors', () => {
  test.each([
    [401, OlostepAuthError, 'Olostep rejected the API key (HTTP 401). Check OLOSTEP_API_KEY.'],
    [402, OlostepCreditsError, 'The Olostep account is out of credits (HTTP 402).'],
    [429, OlostepRateLimitError, 'Olostep rate limit reached (HTTP 429).'],
    [500, OlostepPermanentError, 'HTTP 500: Upstream exploded'],
  ])('HTTP %i -> %o with the exact message', async (status, type, message) => {
    const { client } = testClient(() => ({ status, body: { detail: 'Upstream exploded' } }));
    const error = await client.scrapes
      .create({ url: 'https://a.dev', formats: ['markdown'] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(type);
    expect((error as Error).message).toBe(message);
  });

  test('other statuses use detail, then message, then title, truncated to 300 characters', () => {
    expect(messageForStatus(400, { message: 'm', title: 't' })).toBe('HTTP 400: m');
    expect(messageForStatus(404, { title: 'Not found' })).toBe('HTTP 404: Not found');
    expect(messageForStatus(418, 'plain text body')).toBe('HTTP 418: plain text body');
    expect(messageForStatus(418, {})).toBe('HTTP 418');
    expect(messageForStatus(400, { detail: 'x'.repeat(1000) })).toHaveLength(300);
  });

  test('403 keeps the API error code, so callers can tell "not enabled" apart', async () => {
    const { client } = testClient(() => ({
      status: 403,
      body: { code: 'access_restricted', title: 'Access restricted' },
    }));
    const error = await client.scrapes
      .create({ url: 'https://a.dev', formats: ['json'] })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'permanent', status: 403, code: 'access_restricted' });
  });
});

describe('retries', () => {
  test.each([429, 502, 503, 504])('HTTP %i is retried twice, waiting 1 s then 2 s', async (status) => {
    const { client, calls, sleeps } = testClient(() => ({ status, body: {} }));
    await expect(
      client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] }),
    ).rejects.toBeInstanceOf(status === 429 ? OlostepRateLimitError : OlostepTemporaryError);
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  test.each([400, 401, 402, 403, 404, 422, 500, 501])('HTTP %i is never retried', async (status) => {
    const { client, calls, sleeps } = testClient(() => ({ status, body: {} }));
    await expect(client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] })).rejects.toThrow();
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  test('a retry that succeeds returns the result', async () => {
    let n = 0;
    const { client, calls } = testClient(() => (n++ === 0 ? { status: 503 } : { body: scrapeOk }));
    await expect(
      client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] }),
    ).resolves.toMatchObject({ id: 'scrape_1' });
    expect(calls).toHaveLength(2);
  });

  test('network failures are retried, then reported as a network error', async () => {
    const { client, calls, sleeps } = testClient(() => new TypeError('fetch failed'));
    const error = await client.scrapes
      .create({ url: 'https://a.dev', formats: ['markdown'] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OlostepNetworkError);
    expect((error as Error).message).toBe('Could not reach Olostep (POST /scrapes): fetch failed');
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  test('a cancelled call is not retried', async () => {
    const controller = new AbortController();
    const { client, calls } = testClient(() => {
      controller.abort();
      return new DOMException('aborted', 'AbortError');
    });
    await expect(
      client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] }, { signal: controller.signal }),
    ).rejects.toThrow('Request cancelled before POST /scrapes could finish.');
    expect(calls).toHaveLength(1);
  });

  test('every call has a timeout', async () => {
    const { fetch } = fakeFetch(
      (call) =>
        new Promise((_, reject) => {
          void call;
          setTimeout(() => reject(new DOMException('timed out', 'TimeoutError')), 5);
        }),
    );
    const client = createOlostepClient({ apiKey: 'k', fetch, sleep: async () => undefined, timeoutMs: 1 });
    await expect(client.scrapes.create({ url: 'https://a.dev', formats: ['markdown'] })).rejects.toThrow(
      'Could not reach Olostep (POST /scrapes): timed out',
    );
  });
});

describe('crawls', () => {
  test('waitTillDone polls every 5 s until completed', async () => {
    let polls = 0;
    const { client, sleeps } = testClient(
      routes({
        'GET /crawls/c1': () => ({
          body: { id: 'c1', status: ++polls < 3 ? 'in_progress' : 'completed', pages_count: 4 },
        }),
      }),
    );
    const result = await client.crawls.waitTillDone('c1');
    expect(result).toEqual({ info: { id: 'c1', status: 'completed', pages_count: 4 }, timedOut: false });
    expect(sleeps).toEqual([5000, 5000]);
  });

  test('waitTillDone stops at maxWaitMs and says so', async () => {
    const { client } = testClient(
      routes({ 'GET /crawls/c1': { body: { id: 'c1', status: 'in_progress' } } }),
    );
    const result = await client.crawls.waitTillDone('c1', { maxWaitMs: 1, pollMs: 5000 });
    expect(result.timedOut).toBe(true);
  });

  test('pages and retrieve send their query parameters', async () => {
    const { client, calls } = testClient(
      routes({
        'GET /crawls/c1/pages': {
          body: { pages: [{ url: 'https://a.dev', retrieve_id: 'r1' }], cursor: 20 },
        },
        'GET /retrieve': { body: { markdown_content: 'x' } },
      }),
    );
    await client.crawls.pages('c1', { cursor: 0, limit: 20 });
    await client.retrieve('r1', ['markdown']);
    expect(calls.map((c) => c.url.search)).toEqual([
      '?cursor=0&limit=20',
      '?retrieve_id=r1&formats=markdown',
    ]);
  });
});

describe('batches', () => {
  test('create sends items with custom ids and the parser; items and waitTillDone read the batch', async () => {
    let polls = 0;
    const { client, calls, sleeps } = testClient(
      routes({
        'POST /batches': { body: { id: 'b1', status: 'in_progress', credits_consumed: null } },
        'GET /batches/b1': () => ({
          body: { id: 'b1', status: ++polls < 2 ? 'in_progress' : 'completed', credits_consumed: 3 },
        }),
        'GET /batches/b1/items': {
          body: { items: [{ custom_id: 'q1', retrieve_id: 'r1', url: 'https://gemini.google.com/?q=x' }] },
        },
      }),
    );
    const batch = await client.batches.create({
      items: [{ url: 'https://gemini.google.com/?q=x', customId: 'q1' }],
      parser: '@olostep/gemini-results',
    });
    expect(calls[0]?.body).toEqual({
      items: [{ url: 'https://gemini.google.com/?q=x', custom_id: 'q1' }],
      parser: { id: '@olostep/gemini-results' },
    });
    const done = await client.batches.waitTillDone(batch.id);
    expect(done).toEqual({ info: { id: 'b1', status: 'completed', credits_consumed: 3 }, timedOut: false });
    expect(sleeps).toEqual([5000]);
    expect((await client.batches.items('b1')).items[0]?.retrieve_id).toBe('r1');
  });

  test('waitTillDone stops at maxWaitMs and says so', async () => {
    const { client } = testClient(
      routes({ 'GET /batches/b1': { body: { id: 'b1', status: 'in_progress' } } }),
    );
    expect((await client.batches.waitTillDone('b1', { maxWaitMs: 1 })).timedOut).toBe(true);
  });
});

describe('hosted content', () => {
  const hostedUrl = 'https://olostep-storage.s3.us-east-1.amazonaws.com/text_abc.txt';

  test('downloads from Olostep storage without the API key', async () => {
    const { client, calls } = testClient(() => ({ text: '<urlset/>' }));
    await expect(client.hosted(hostedUrl)).resolves.toBe('<urlset/>');
    expect(calls[0]?.headers.Authorization).toBeUndefined();
  });

  test.each([
    'https://evil.example/file.txt',
    'http://olostep-storage.s3.us-east-1.amazonaws.com/x',
    'not a url',
  ])('refuses %s', async (url) => {
    const { client, calls } = testClient(() => ({ text: 'x' }));
    await expect(client.hosted(url)).rejects.toBeInstanceOf(OlostepPermanentError);
    expect(calls).toHaveLength(0);
  });

  test('refuses content over the size cap', async () => {
    const { client } = testClient(() => ({ text: 'x'.repeat(20) }));
    await expect(client.hosted(hostedUrl, { maxBytes: 10 })).rejects.toThrow('too large');
  });

  test('retries gateway errors like other calls', async () => {
    let n = 0;
    const { client, calls } = testClient(() => (n++ === 0 ? { status: 503 } : { text: 'ok' }));
    await expect(client.hosted(hostedUrl)).resolves.toBe('ok');
    expect(calls).toHaveLength(2);
  });
});

test('defaultSleep waits, and rejects early when aborted', async () => {
  await expect(defaultSleep(1)).resolves.toBeUndefined();
  const controller = new AbortController();
  const pending = defaultSleep(10_000, controller.signal);
  controller.abort(new Error('stop'));
  await expect(pending).rejects.toThrow('stop');
});
