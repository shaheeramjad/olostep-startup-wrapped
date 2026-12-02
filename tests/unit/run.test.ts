import { describe, expect, test } from 'vitest';
import { DEFAULT_LIMITS } from '../../lib/config/limits';
import { silentLogger } from '../../lib/log/logger';
import { runWrapped } from '../../lib/pipeline/run';
import type { ProgressEvent } from '../../lib/pipeline/types';
import { TEST_SITE, fakeLlm, routes, testClient, type FakeCall, type FakeReply } from '../helpers/fakes';

const homepage = '# Acme\n' + 'Acme sends transactional email for developers. '.repeat(10);
const profileOutput = {
  isStartupSite: true,
  name: 'Acme',
  category: 'email api',
  audience: 'developers',
  oneLiner: 'Email for developers.',
  questions: ['What is the best email API for developers?'],
};
const llmHandlers = {
  profile: () => profileOutput,
  competitors: () => ({ answers: [{ id: '0', brands: ['Postbox'] }] }),
  roast: () => ({
    candidates: [
      {
        roast: 'Acme said “emails” so often the inbox asked for a break this year.',
        prediction: 'In 2027, Acme finally learns a synonym.',
      },
    ],
  }),
  moderation: () => ({ safe: true, reason: 'ok' }),
};

function site(overrides: Partial<Record<string, (call: FakeCall) => FakeReply>> = {}) {
  const scrape = (call: FakeCall): FakeReply => {
    const body = call.body as { url_to_scrape: string; parser?: { id: string } };
    if (body.parser)
      return {
        body: {
          id: 'p',
          credits_consumed: 2,
          result: { json_content: JSON.stringify({ answer_markdown: 'Postbox, then Acme.' }) },
        },
      };
    if (body.url_to_scrape === TEST_SITE.url)
      return { body: { id: 'h', credits_consumed: 1, result: { markdown_content: homepage } } };
    if (body.url_to_scrape.endsWith('/changelog'))
      return {
        body: {
          id: 'l',
          credits_consumed: 1,
          result: {
            markdown_content: '- Nov 2, 2026 ## Funnels\n- Oct 1, 2026 ## Webhooks\n- Sep 1, 2026 ## Inbound',
          },
        },
      };
    return { body: { id: 's', credits_consumed: 1, result: { html_content: '' } } };
  };
  return routes({
    'POST /scrapes': overrides.scrape ?? scrape,
    'POST /maps': { body: { urls: ['https://acme.dev/', 'https://acme.dev/changelog'] } },
    'POST /crawls': { body: { id: 'c1', status: 'in_progress' } },
    'GET /crawls/c1': { body: { id: 'c1', status: 'completed', pages_count: 2, credits_consumed: 2 } },
    'GET /crawls/c1/pages': {
      body: {
        pages: [
          { url: 'https://acme.dev/', retrieve_id: 'r1' },
          { url: 'https://acme.dev/x', retrieve_id: 'r2' },
        ],
      },
    },
    'GET /retrieve': {
      body: { markdown_content: 'Transactional emails and webhooks. Emails for developers, webhooks too.' },
    },
    'POST /searches':
      overrides.search ??
      (() => ({
        body: {
          id: 'q',
          credits_consumed: 15,
          result: { links: [{ url: 'https://news.dev/acme', title: 'Acme raises the bar' }] },
        },
      })),
  });
}

const deps = (route: ReturnType<typeof site>, llm = fakeLlm(llmHandlers)) => ({
  olostep: testClient(route).client,
  llm,
  logger: silentLogger,
  now: () => new Date('2026-12-01T12:00:00Z'),
});
const limits = { ...DEFAULT_LIMITS, aiEngines: ['chatgpt' as const] };

describe('runWrapped', () => {
  test('happy path: every card, sources, usage, timings and progress', async () => {
    const events: ProgressEvent[] = [];
    const result = await runWrapped(
      { site: TEST_SITE, handle: ' @acme ', id: 'job-1' },
      deps(site()),
      limits,
      (e) => events.push(e),
    );
    if (!result.ok) throw new Error(result.error.kind);
    const w = result.value;
    expect(w).toMatchObject({
      id: 'job-1',
      year: 2026,
      handle: '@acme',
      status: 'complete',
      profile: { name: 'Acme' },
    });
    expect(Object.values(w.cards).map((c) => c.status)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
    expect(w.cards.shipped).toMatchObject({ data: { total: 3, byKind: { changelog: 3 } } });
    expect(w.hook).toEqual({ value: '3', label: 'things shipped in 2026', approximate: true });
    expect(w.cards.ai).toMatchObject({
      data: { mentioned: 1, answered: 1, topCompetitors: [{ name: 'Postbox', count: 1 }] },
    });
    expect(w.sources.map((s) => s.card)).toEqual(expect.arrayContaining(['shipped', 'mentions']));
    expect(w.usage.creditsTotal).toBeGreaterThan(0);
    expect(w.usage.llm.map((e) => e.task)).toEqual(['profile', 'competitors', 'roast', 'moderation']);
    expect(w.timings.map((t) => t.step).sort()).toEqual([
      'aiVisibility',
      'crawl',
      'discover',
      'homepage',
      'mentions',
      'profile',
      'roast',
      'shipped',
      'themes',
    ]);
    // Every step announces itself and finishes.
    for (const step of w.timings.map((t) => t.step)) {
      expect(events.filter((e) => e.step === step).map((e) => e.state)).toEqual(['running', 'done']);
    }
  });

  test('one failed step still completes the Wrapped, with a friendly note on that card', async () => {
    const result = await runWrapped(
      { site: TEST_SITE },
      deps(site({ search: () => ({ status: 500 }) })),
      limits,
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        status: 'partial',
        cards: { mentions: { status: 'unavailable', note: 'Web search didn’t come back this time.' } },
      },
    });
  });

  test('a homepage with almost no text stops before the expensive steps', async () => {
    const tiny = (call: FakeCall): FakeReply =>
      (call.body as { url_to_scrape: string }).url_to_scrape === TEST_SITE.url
        ? { body: { id: 'h', result: { markdown_content: 'Coming soon' } } }
        : { body: { id: 's', result: {} } };
    const route = site({ scrape: tiny });
    const d = deps(route);
    const result = await runWrapped({ site: TEST_SITE }, d, limits);
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'too_small', message: 'We couldn’t find enough on this site to make a Wrapped yet.' },
    });
  });

  test('an unreachable homepage, or a page that is not a startup site, stops the run', async () => {
    const down = site({ scrape: () => ({ status: 400, body: { detail: 'unreachable' } }) });
    expect(await runWrapped({ site: TEST_SITE }, deps(down), limits)).toMatchObject({
      ok: false,
      error: { kind: 'unreachable' },
    });
    const parked = fakeLlm({ ...llmHandlers, profile: () => ({ ...profileOutput, isStartupSite: false }) });
    expect(await runWrapped({ site: TEST_SITE }, deps(site(), parked), limits)).toMatchObject({
      ok: false,
      error: { kind: 'not_startup' },
    });
  });

  test('a bad key or no credits stops everything and reports credits already spent', async () => {
    const noCredits = site({ search: () => ({ status: 402 }) });
    const result = await runWrapped({ site: TEST_SITE }, deps(noCredits), limits);
    expect(result).toMatchObject({ ok: false, error: { kind: 'credits' } });
    if (!result.ok) expect(result.error.usage.creditsTotal).toBeGreaterThan(0);
    const badKey = site({ scrape: () => ({ status: 401 }) });
    expect(await runWrapped({ site: TEST_SITE }, deps(badKey), limits)).toMatchObject({
      ok: false,
      error: { kind: 'auth' },
    });
  });
});
