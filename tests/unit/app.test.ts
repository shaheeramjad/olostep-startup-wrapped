import { describe, expect, test } from 'vitest';
import { siteUrl } from '../../lib/config/app';
import { DEFAULT_LIMITS } from '../../lib/config/limits';
import { silentLogger } from '../../lib/log/logger';
import {
  executeJob,
  isValidSlug,
  isWorthCaching,
  makeSlug,
  randomSlugId,
  startWrapped,
  type JobServices,
} from '../../lib/jobs/service';
import type { RunError } from '../../lib/pipeline/run';
import type { Wrapped } from '../../lib/pipeline/types';
import { err, ok, type Result } from '../../lib/result';
import {
  firstSentence,
  hookValue,
  imageAlt,
  madeAgo,
  shareLinks,
  shareText,
  shortDomain,
} from '../../lib/share/text';
import { bragRank } from '../../lib/compare';
import { parseShareChannel } from '../../lib/usage/share';
import { MemoryRateLimiter } from '../../lib/limits/rateLimit';
import { MemoryStore } from '../../lib/store/memory';
import { themeCss } from '../../lib/theme/css';
import { color } from '../../lib/theme/tokens';
import { listEngines, progressSteps, finishedCount } from '../../lib/ui/steps';

const NOW = new Date('2026-12-02T10:00:00Z');

function wrappedFixture(overrides: Partial<Wrapped['cards']> = {}): Wrapped {
  const none = { status: 'unavailable' as const, note: 'n' };
  return {
    version: 1,
    id: 'acme-dev-abc234',
    createdAt: NOW.toISOString(),
    year: 2026,
    site: { url: 'https://acme.dev', hostname: 'acme.dev', domain: 'acme.dev' },
    handle: null,
    profile: { name: 'Acme', category: null, audience: null, oneLiner: null, questions: [], origin: 'llm' },
    status: 'complete',
    cards: {
      shipped: none,
      words: {
        status: 'ok',
        data: { pagesRead: 3, topWords: [{ term: 'emails', count: 9, pages: 3 }], topPhrases: [] },
      },
      ai: none,
      mentions: { status: 'ok', data: { queries: [], items: [] } },
      roast: {
        status: 'ok',
        data: { roast: 'Acme said emails a lot. Truly.', prediction: 'In 2027, more.', origin: 'llm' },
      },
      ...overrides,
    },
    hook: { value: '42', label: 'things shipped in 2026', approximate: true },
    sources: [],
    usage: { credits: [], creditsTotal: 0, creditsEstimated: false, llm: [], llmCostUsd: 0 },
    timings: [],
    durationMs: 1,
  };
}

function services(
  run: JobServices['run'] = async () => ok(wrappedFixture()),
  limits: Partial<typeof DEFAULT_LIMITS> = {},
) {
  const scheduled: (() => Promise<void>)[] = [];
  const store = new MemoryStore(() => NOW.getTime());
  const svc: JobServices = {
    store,
    limits: { ...DEFAULT_LIMITS, ...limits },
    limiter: new MemoryRateLimiter(limits.perIpPerHour ?? DEFAULT_LIMITS.perIpPerHour, 3600, () =>
      NOW.getTime(),
    ),
    blocklist: ['x.com'],
    resolve: async () => ['93.184.216.34'],
    now: () => NOW,
    randomId: () => 'abc234',
    schedule: (task) => scheduled.push(task),
    run,
    logger: silentLogger,
  };
  return { svc, store, scheduled, runAll: () => Promise.all(scheduled.splice(0).map((task) => task())) };
}

describe('slugs', () => {
  test('domain plus id, lowercase and safe', () => {
    expect(makeSlug('Resend.com', 'k3f9qa')).toBe('resend-com-k3f9qa');
    expect(makeSlug('my_app.vercel.app', 'abc234')).toBe('my-app-vercel-app-abc234');
    expect(randomSlugId()).toMatch(/^[a-z2-9]{6}$/);
    expect(isValidSlug('resend-com-k3f9qa')).toBe(true);
    expect(isValidSlug('../etc/passwd')).toBe(false);
  });
});

describe('startWrapped', () => {
  test('validates input and the URL', async () => {
    const { svc } = services();
    expect(await startWrapped(svc, null)).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', status: 400 },
    });
    expect(await startWrapped(svc, { url: 'acme.dev', handle: 'bad handle!' })).toMatchObject({
      ok: false,
      error: { code: 'invalid_input' },
    });
    expect(await startWrapped(svc, { url: 'https://x.com/acme' })).toMatchObject({
      ok: false,
      error: { code: 'blocked' },
    });
  });

  test('starts a job, runs it in the background and stores the result', async () => {
    const { svc, store, runAll } = services();
    const started = await startWrapped(svc, { url: 'acme.dev', name: '  Acme \u0007 Inc ', handle: 'acme' });
    expect(started).toEqual({ ok: true, value: { slug: 'acme-dev-abc234', cached: false } });
    expect(await store.getRecord('acme-dev-abc234')).toMatchObject({
      status: 'running',
      input: { name: 'Acme Inc', handle: '@acme' },
    });
    await runAll();
    expect(await store.getRecord('acme-dev-abc234')).toMatchObject({
      status: 'complete',
      wrapped: { id: 'acme-dev-abc234' },
    });
  });

  test('a fresh Wrapped is reused (cached); a running one is joined', async () => {
    const { svc, runAll } = services();
    await startWrapped(svc, { url: 'acme.dev' });
    expect(await startWrapped(svc, { url: 'https://www.acme.dev/pricing' })).toEqual({
      ok: true,
      value: { slug: 'acme-dev-abc234', cached: false },
    });
    await runAll();
    expect(await startWrapped(svc, { url: 'acme.dev' })).toEqual({
      ok: true,
      value: { slug: 'acme-dev-abc234', cached: true },
    });
  });

  test('busy when another request holds the lock before its record exists', async () => {
    const { svc, store } = services();
    await store.acquireLock('run:acme.dev', 60);
    expect(await startWrapped(svc, { url: 'acme.dev' })).toMatchObject({
      ok: false,
      error: { code: 'busy', status: 409 },
    });
  });
});

describe('executeJob', () => {
  test('progress is written step by step; a failed run frees the domain', async () => {
    const run = async (
      _request: unknown,
      onProgress: (e: { step: 'homepage'; state: 'running' | 'done'; at: string }) => void,
    ): Promise<Result<Wrapped, RunError>> => {
      onProgress({ step: 'homepage', state: 'running', at: NOW.toISOString() });
      onProgress({ step: 'homepage', state: 'done', at: NOW.toISOString() });
      return err({ kind: 'too_small', message: 'Not enough.', usage: { credits: [], creditsTotal: 1 } });
    };
    const { svc, store, runAll } = services(run as JobServices['run']);
    await startWrapped(svc, { url: 'acme.dev' });
    await runAll();
    expect(await store.getRecord('acme-dev-abc234')).toMatchObject({
      status: 'failed',
      steps: { homepage: 'done' },
      error: { kind: 'too_small' },
    });
    expect(await store.getLatestSlug('acme.dev')).toBeNull();
    expect(await store.acquireLock('run:acme.dev', 60)).toBe(true);
  });

  test('a crash is stored as a friendly failure', async () => {
    const { svc, store } = services(async () => {
      throw new Error('boom');
    });
    const record = {
      slug: 's-abc234',
      domain: 'acme.dev',
      url: 'https://acme.dev',
      status: 'running' as const,
      createdAt: '',
      updatedAt: '',
      steps: {},
      input: {},
    };
    await executeJob(svc, record, {
      site: { url: 'https://acme.dev', hostname: 'acme.dev', domain: 'acme.dev', label: 'acme' },
    });
    expect(await store.getRecord('s-abc234')).toMatchObject({
      status: 'failed',
      error: { message: 'We couldn’t finish this one. Please try again.' },
    });
  });

  test('a Wrapped with fewer than two data cards is not reused', async () => {
    const thin = wrappedFixture({ words: { status: 'unavailable', note: 'n' } });
    expect(isWorthCaching(thin)).toBe(false);
    expect(isWorthCaching(wrappedFixture())).toBe(true);
    const { svc, store, runAll } = services(async () => ok(thin));
    await startWrapped(svc, { url: 'acme.dev' });
    await runAll();
    expect(await store.getLatestSlug('acme.dev')).toBeNull();
  });
});

describe('MemoryStore', () => {
  test('values expire, copies are returned, locks are exclusive', async () => {
    let now = 0;
    const store = new MemoryStore(() => now);
    await store.setLatestSlug('a.dev', 's1', 10);
    expect(await store.getLatestSlug('a.dev')).toBe('s1');
    now = 10_001;
    expect(await store.getLatestSlug('a.dev')).toBeNull();
    expect(await store.acquireLock('k', 5)).toBe(true);
    expect(await store.acquireLock('k', 5)).toBe(false);
    await store.releaseLock('k');
    expect(await store.acquireLock('k', 5)).toBe(true);
    const record = {
      slug: 's',
      domain: 'a.dev',
      url: 'u',
      status: 'running' as const,
      createdAt: '',
      updatedAt: '',
      steps: {},
      input: {},
    };
    await store.putRecord(record, 60);
    const copy = await store.getRecord('s');
    if (!copy) throw new Error('record missing');
    copy.status = 'failed';
    expect((await store.getRecord('s'))?.status).toBe('running');
    await store.clearLatestSlug('a.dev');
  });
});

describe('share text', () => {
  test('estimates say about; long domains shorten in the middle', () => {
    expect(hookValue({ value: '42', label: 'x', approximate: true })).toBe('about 42');
    expect(hookValue({ value: '3/3', label: 'x', approximate: false })).toBe('3/3');
    const short = shortDomain('a-very-long-startup-name-that-goes-on.example.com');
    expect(short).toBe('a-very-long-st…n.example.com');
    expect(short).toHaveLength(28);
    expect(shortDomain('acme.dev')).toBe('acme.dev');
    expect(firstSentence('Short one. Then more!')).toBe('Short one.');
    expect(firstSentence('No end')).toBe('No end');
  });

  test('share links, text and alt text', () => {
    const wrapped = wrappedFixture();
    expect(shareText(wrapped)).toBe(
      'Acme’s 2026, wrapped: about 42 things shipped in 2026. Made with @olostep',
    );
    // A flattering rank goes in; LinkedIn's caption names Olostep, since a tag is made in LinkedIn.
    const rank = { percent: 95, others: 40 };
    expect(shareText(wrapped, rank)).toBe(
      'Acme’s 2026, wrapped: about 42 things shipped in 2026. Shipped more than 95% of the 40 startups wrapped so far. Made with @olostep',
    );
    expect(shareText(wrapped, rank, 'linkedin')).toMatch(/so far\. Made with Olostep\.$/);
    expect(bragRank(rank, 50)).toEqual(rank);
    expect(bragRank({ percent: 45, others: 40 }, 50)).toBeNull();
    expect(bragRank(null, 50)).toBeNull();
    expect(parseShareChannel({ channel: 'linkedin' })).toBe('linkedin');
    expect(parseShareChannel({ channel: 'usage:hack' })).toBeNull();
    expect(parseShareChannel('x')).toBeNull();
    const links = shareLinks('https://w.dev/w/acme', 'Hi & bye');
    expect(links.x).toBe(
      'https://x.com/intent/post?text=Hi%20%26%20bye&url=https%3A%2F%2Fw.dev%2Fw%2Facme%3Fref%3Dx',
    );
    expect(links.linkedin).toBe(
      'https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fw.dev%2Fw%2Facme%3Fref%3Dlinkedin',
    );
    expect(imageAlt(wrapped)).toContain('Roast: Acme said emails a lot.');
    expect(madeAgo('2026-12-02T09:00:00Z', NOW)).toBe('today');
    expect(madeAgo('2026-12-01T09:00:00Z', NOW)).toBe('yesterday');
    expect(madeAgo('2026-11-28T09:00:00Z', NOW)).toBe('4 days ago');
  });
});

describe('UI copy and theme', () => {
  test('engine lists read naturally', () => {
    expect(listEngines([])).toBe('AI assistants');
    expect(listEngines(['chatgpt'])).toBe('ChatGPT');
    expect(listEngines(['chatgpt', 'gemini'])).toBe('ChatGPT and Gemini');
    expect(listEngines(['chatgpt', 'perplexity', 'gemini'])).toBe('ChatGPT, Perplexity and Gemini');
    expect(progressSteps(['chatgpt']).map((s) => s.step)).toHaveLength(9);
    expect(finishedCount({ homepage: 'done', crawl: 'running', mentions: 'failed' })).toBe(2);
  });

  test('every colour token becomes a CSS variable', () => {
    const css = themeCss();
    expect(css).toContain(`--olo-primary: ${color.primary};`);
    expect(css).toContain(`--olo-primary-pressed: ${color.primaryPressed};`);
    expect(css).toContain('--olo-text-base: 1rem;');
    expect(
      Object.keys(color).every((name) =>
        css.includes(`--olo-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:`),
      ),
    ).toBe(true);
  });

  test('siteUrl: explicit, then Vercel, then localhost', () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: 'https://wrapped.dev/' })).toBe('https://wrapped.dev');
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'wrapped.vercel.app' })).toBe(
      'https://wrapped.vercel.app',
    );
    expect(siteUrl({ PORT: '4000' })).toBe('http://localhost:4000');
  });
});
