import { describe, expect, test } from 'vitest';
import { OlostepCreditsError } from '../../lib/olostep/errors';
import {
  checkAiVisibility,
  cleanBrands,
  positionOf,
  readSources,
  topCompetitors,
} from '../../lib/pipeline/steps/aiVisibility';
import { crawlSite } from '../../lib/pipeline/steps/crawl';
import { discoverSite } from '../../lib/pipeline/steps/discover';
import { fetchHomepage } from '../../lib/pipeline/steps/homepage';
import { readListingPages } from '../../lib/pipeline/steps/listings';
import { filterMentions, findMentions, mentionQueries } from '../../lib/pipeline/steps/mentions';
import { buildProfile, cleanQuestions } from '../../lib/pipeline/steps/profile';
import type { StartupProfile } from '../../lib/pipeline/types';
import {
  fakeLlm,
  makeCtx,
  routes,
  testClient,
  type FakeCall,
  type FakeReply,
  type FakeRoute,
} from '../helpers/fakes';

const profile: StartupProfile = {
  name: 'Acme',
  category: 'email api',
  audience: 'developers',
  oneLiner: 'Email for developers.',
  questions: ['What is the best email API for developers?', 'Which email service is easiest to integrate?'],
  origin: 'llm',
};
const scraped = (result: Record<string, unknown>, credits = 1) => ({
  body: { id: 's', credits_consumed: credits, result },
});

describe('homepage', () => {
  test('returns markdown and title, and records credits', async () => {
    const { client } = testClient(
      routes({
        'POST /scrapes': scraped({
          markdown_content: '# Acme',
          page_metadata: { title: ' Acme ', status_code: 200 },
        }),
      }),
    );
    const ctx = makeCtx({ olostep: client });
    expect(await fetchHomepage(ctx)).toEqual({ ok: true, value: { markdown: '# Acme', title: 'Acme' } });
    expect(ctx.ledger.credits).toEqual([
      { step: 'homepage', endpoint: 'POST /v1/scrapes', credits: 1, estimated: false },
    ]);
  });

  test('a homepage answering 404 is a failure', async () => {
    const { client } = testClient(
      routes({ 'POST /scrapes': scraped({ markdown_content: 'gone', page_metadata: { status_code: 404 } }) }),
    );
    expect(await fetchHomepage(makeCtx({ olostep: client }))).toMatchObject({
      ok: false,
      error: { step: 'homepage' },
    });
  });
});

describe('profile', () => {
  const homepage = { markdown: '# Acme\nEmail API for developers', title: 'Acme' };
  const output = {
    isStartupSite: true,
    name: 'Acme Inc',
    category: 'Email API',
    audience: 'developers',
    oneLiner: 'Send email.',
    questions: [
      'What is the best email API for developers?',
      'Is Acme any good?',
      'short',
      'What is the best email API for developers?',
    ],
  };

  test('uses the founder’s name, lowercases the category, drops questions that name the startup', async () => {
    const llm = fakeLlm({ profile: () => output });
    const result = await buildProfile(makeCtx({ llm }), homepage, 'ACME');
    expect(result).toEqual({
      ok: true,
      value: {
        name: 'ACME',
        category: 'email api',
        audience: 'developers',
        oneLiner: 'Send email.',
        questions: ['What is the best email API for developers?'],
        origin: 'llm',
      },
    });
    expect(llm.requests[0]?.prompt).toContain('<page>');
  });

  test('not a startup site -> not_startup', async () => {
    const llm = fakeLlm({ profile: () => ({ ...output, isStartupSite: false }) });
    expect(await buildProfile(makeCtx({ llm }), homepage, undefined)).toEqual({
      ok: false,
      error: { kind: 'not_startup' },
    });
  });

  test('LLM failure falls back to the domain name with no questions (no invented category)', async () => {
    const llm = fakeLlm({ profile: () => ({ kind: 'network', message: 'down' }) });
    expect(await buildProfile(makeCtx({ llm }), homepage, undefined)).toMatchObject({
      ok: true,
      value: { name: 'Acme', category: null, questions: [], origin: 'fallback' },
    });
  });

  test('cleanQuestions caps the count', () => {
    expect(
      cleanQuestions(['Question number one?', 'Question number two?', 'Question number three?'], ['Acme'], 2),
    ).toHaveLength(2);
  });
});

describe('discover', () => {
  const urlset = (locs: string[]) =>
    `<urlset>${locs.map((l) => `<url><loc>${l}</loc><lastmod>2026-05-01</lastmod></url>`).join('')}</urlset>`;

  test('robots.txt sitemaps first, index children by priority, hosted files downloaded', async () => {
    const hosted = 'https://olostep-storage.s3.us-east-1.amazonaws.com/big.txt';
    const scrape = (call: FakeCall) => {
      const url = (call.body as { url_to_scrape: string }).url_to_scrape;
      if (url.endsWith('/robots.txt'))
        return scraped({
          text_content: 'Sitemap: https://acme.dev/sitemap_index.xml\nSitemap: https://other.dev/s.xml',
        });
      if (url.endsWith('/sitemap_index.xml'))
        return scraped({
          html_content:
            '<a href="https://acme.dev/pages.xml">p</a><a href="https://acme.dev/changelog.xml">c</a>',
        });
      if (url.endsWith('/changelog.xml'))
        return scraped({ html_content: '', size_exceeded: true, html_hosted_url: hosted });
      return scraped({ html_content: urlset(['https://acme.dev/about']) });
    };
    const { client, calls } = testClient((call) => {
      if (call.url.hostname.startsWith('olostep-storage'))
        return { text: urlset(['https://acme.dev/changelog/a', 'https://evil.dev/x']) };
      return routes({
        'POST /scrapes': scrape,
        'POST /maps': { body: { urls: ['https://acme.dev/', 'https://cdn.other.dev/x'] } },
      })(call);
    });
    const ctx = makeCtx({ olostep: client, limits: { maxSitemaps: 2 } });
    const result = await discoverSite(ctx);
    expect(result).toMatchObject({
      ok: true,
      value: {
        urls: ['https://acme.dev/'],
        sitemapEntries: [{ loc: 'https://acme.dev/changelog/a' }, { loc: 'https://acme.dev/about' }],
        sitemapsRead: [
          'https://acme.dev/sitemap_index.xml',
          'https://acme.dev/changelog.xml',
          'https://acme.dev/pages.xml',
        ],
      },
    });
    expect(calls.some((c) => c.url.hostname === 'other.dev')).toBe(false);
    // Map reported no credits: the documented price is used and marked as estimated.
    expect(ctx.ledger.credits.find((c) => c.endpoint === 'POST /v1/maps')).toEqual({
      step: 'discover',
      endpoint: 'POST /v1/maps',
      credits: 1,
      estimated: true,
    });
    // Map is called without exclude_urls (they make /v1/maps return 404).
    expect(calls.find((c) => c.url.pathname.endsWith('/maps'))?.body).toEqual({
      url: 'https://acme.dev',
      include_subdomain: false,
    });
  });

  test('falls back to /sitemap.xml; a failed map with a sitemap still succeeds', async () => {
    const { client } = testClient(
      routes({
        'POST /maps': { status: 404, body: { error: 'Could not retrieve page URLs from the sitemap.' } },
        'POST /scrapes': (call) =>
          (call.body as { url_to_scrape: string }).url_to_scrape.endsWith('/sitemap.xml')
            ? scraped({ html_content: urlset(['https://acme.dev/blog/a']) })
            : scraped({ text_content: '' }),
      }),
    );
    expect(await discoverSite(makeCtx({ olostep: client }))).toMatchObject({
      ok: true,
      value: { urls: [], sitemapEntries: [{ loc: 'https://acme.dev/blog/a' }] },
    });
  });

  test('fails only when both map and sitemaps give nothing; out of credits is rethrown', async () => {
    const { client } = testClient(
      routes({ 'POST /maps': { status: 500 }, 'POST /scrapes': { status: 500 } }),
    );
    expect(await discoverSite(makeCtx({ olostep: client }))).toMatchObject({
      ok: false,
      error: { step: 'discover' },
    });
    const broke = testClient(() => ({ status: 402 })).client;
    await expect(discoverSite(makeCtx({ olostep: broke }))).rejects.toBeInstanceOf(OlostepCreditsError);
  });
});

describe('crawl', () => {
  test('crawls, pages through results, skips translations and unreadable pages', async () => {
    let pageCalls = 0;
    const { client, calls } = testClient(
      routes({
        'POST /crawls': { body: { id: 'c1', status: 'in_progress' } },
        'GET /crawls/c1': { body: { id: 'c1', status: 'completed', pages_count: 4, credits_consumed: 4 } },
        'GET /crawls/c1/pages': () =>
          pageCalls++ === 0
            ? {
                body: {
                  pages: [
                    { url: 'https://acme.dev/', retrieve_id: 'r1' },
                    { url: 'https://acme.dev/de/x', retrieve_id: 'r2' },
                  ],
                  cursor: 2,
                },
              }
            : {
                body: {
                  pages: [
                    { url: 'https://acme.dev/blog', retrieve_id: 'r3' },
                    { url: 'https://acme.dev/empty', retrieve_id: null },
                  ],
                  cursor: null,
                },
              },
        'GET /retrieve': (call) => ({
          body: { markdown_content: call.url.searchParams.get('retrieve_id') === 'r3' ? '' : '# Home\ntext' },
        }),
      }),
    );
    const ctx = makeCtx({ olostep: client, limits: { maxPages: 10 } });
    const result = await crawlSite(ctx);
    expect(result).toEqual({
      ok: true,
      value: {
        pages: [{ url: 'https://acme.dev/', markdown: '# Home\ntext', title: 'Home' }],
        partial: false,
      },
    });
    expect(calls.filter((c) => c.url.pathname.endsWith('/retrieve'))).toHaveLength(2);
    const created = calls.find((c) => c.method === 'POST')?.body as {
      exclude_urls: string[];
      max_pages: number;
      timeout: number;
    };
    expect(created.exclude_urls).toEqual(expect.arrayContaining(['/careers/**', '/de/**', '/pt-*/**']));
    expect(created).toMatchObject({ max_pages: 10, timeout: 90 });
    expect(ctx.ledger.credits).toEqual([
      { step: 'crawl', endpoint: 'POST /v1/crawls', credits: 4, estimated: false },
    ]);
  });

  test('a failed crawl or one with no readable pages is a step failure', async () => {
    const failed = testClient(
      routes({
        'POST /crawls': { body: { id: 'c1', status: 'in_progress' } },
        'GET /crawls/c1': { body: { id: 'c1', status: 'failed' } },
      }),
    ).client;
    expect(await crawlSite(makeCtx({ olostep: failed }))).toMatchObject({
      ok: false,
      error: { step: 'crawl' },
    });
    const empty = testClient(
      routes({
        'POST /crawls': { body: { id: 'c1', status: 'in_progress' } },
        'GET /crawls/c1': { body: { id: 'c1', status: 'completed' } },
        'GET /crawls/c1/pages': { body: { pages: [] } },
      }),
    ).client;
    expect(await crawlSite(makeCtx({ olostep: empty }))).toMatchObject({
      ok: false,
      error: { detail: expect.stringContaining('no readable pages') },
    });
  });
});

describe('listing pages', () => {
  test('scrapes changelog and blog listings, ignoring failures', async () => {
    const { client } = testClient(
      routes({
        'POST /scrapes': (call) =>
          (call.body as { url_to_scrape: string }).url_to_scrape.endsWith('/blog')
            ? { status: 500 }
            : scraped({ markdown_content: '# Changelog\n- Nov 2, 2026 ## Funnels' }),
      }),
    );
    const ctx = makeCtx({ olostep: client });
    const pages = await readListingPages(ctx, [
      'https://acme.dev/blog',
      'https://acme.dev/changelog',
      'https://acme.dev/pricing',
    ]);
    expect(pages).toEqual([
      {
        url: 'https://acme.dev/changelog',
        markdown: '# Changelog\n- Nov 2, 2026 ## Funnels',
        title: 'Changelog',
      },
    ]);
  });
});

describe('AI visibility', () => {
  const answer = (text: string, sources: unknown[] = []) =>
    scraped({ json_content: JSON.stringify({ answer_markdown: text, sources, raw_response: 'x' }) }, 2);

  test('asks each engine each question, detects mentions, positions and competitors', async () => {
    const { client, calls } = testClient(
      routes({
        'POST /batches': {
          status: 403,
          body: { code: 'access_restricted', detail: 'This parser is not available.' },
        },
        'POST /scrapes': (call) => {
          const body = call.body as { url_to_scrape: string; parser: { id: string } };
          if (body.parser.id === '@olostep/perplexity-results')
            return { status: 400, body: { detail: 'bad' } };
          return body.url_to_scrape.includes('easiest')
            ? answer('Try Postbox or Mailgo.', [{ url: 'https://acme.dev/docs', title: 'Acme docs' }])
            : answer('1. Postbox\n2. Acme\n3. Mailgo', [
                { url: 'https://review.dev/x?utm_source=chatgpt.com', title: 'Review' },
                { url: 'https://review.dev/x' },
                { nope: 1 },
              ]);
        },
      }),
    );
    const llm = fakeLlm({
      competitors: () => ({
        answers: [
          { id: '0', brands: ['Postbox', 'Acme', 'Mailgo', 'Ghostmail'] },
          { id: '1', brands: ['Postbox', 'Mailgo'] },
        ],
      }),
    });
    const ctx = makeCtx({ olostep: client, llm, limits: { aiEngines: ['chatgpt', 'perplexity', 'gemini'] } });
    const result = await checkAiVisibility(ctx, profile);
    if (!result.ok) throw new Error('expected ok');
    const data = result.value;

    expect(calls).toHaveLength(5);
    expect(data).toMatchObject({
      answered: 2,
      mentioned: 2,
      enginesAnswered: ['chatgpt'],
      enginesFailed: ['perplexity', 'gemini'],
    });
    expect(data.answers[0]).toMatchObject({
      engine: 'chatgpt',
      mentioned: true,
      position: 2,
      brands: ['Postbox', 'Mailgo'],
      sources: [{ url: 'https://review.dev/x', title: 'Review' }],
    });
    // Mentioned through a cited source only: no position.
    expect(data.answers[1]).toMatchObject({ mentioned: true, position: null });
    expect(data.answers.find((a) => a.engine === 'gemini')?.note).toBe('Gemini isn’t available yet.');
    expect(data.answers.find((a) => a.engine === 'perplexity')?.note).toBe(
      'Perplexity didn’t answer in time.',
    );
    expect(data.topCompetitors).toEqual([
      { name: 'Mailgo', count: 2 },
      { name: 'Postbox', count: 2 },
    ]);
    expect(ctx.ledger.creditsTotal).toBe(4);
  });

  describe('Gemini, through one batch', () => {
    const geminiJson = (text: string) =>
      JSON.stringify({
        answer_markdown: text,
        sources: [{ position: 1, label: 'Review', url: 'https://review.dev/y' }],
      });
    const batchRoutes = (overrides: Record<string, FakeReply | FakeRoute> = {}) =>
      routes({
        'POST /batches': { body: { id: 'b1', status: 'in_progress', credits_consumed: null } },
        'GET /batches/b1': { body: { id: 'b1', status: 'completed', credits_consumed: 6 } },
        'GET /batches/b1/items': {
          body: {
            items: [
              { custom_id: 'q2', retrieve_id: 'r2', url: 'https://gemini.google.com/?q=2' },
              { custom_id: 'q1', retrieve_id: 'r1', url: 'https://gemini.google.com/?q=1' },
            ],
          },
        },
        'GET /retrieve': (call) => ({
          body: {
            json_content: geminiJson(
              call.url.searchParams.get('retrieve_id') === 'r1' ? '1. Acme\n2. Postbox' : 'Postbox only',
            ),
          },
        }),
        ...overrides,
      });
    const gemini = (route: FakeRoute, aiTimeoutSeconds = 120) => {
      const { client, calls } = testClient(route);
      const ctx = makeCtx({
        olostep: client,
        llm: fakeLlm({}),
        limits: { aiEngines: ['gemini'], aiTimeoutSeconds },
      });
      return { ctx, calls, run: () => checkAiVisibility(ctx, profile) };
    };

    test('asks every question in one batch and matches answers by custom id', async () => {
      const { ctx, calls, run } = gemini(batchRoutes());
      const result = await run();
      if (!result.ok) throw new Error('expected ok');
      expect(calls[0]?.body).toEqual({
        items: profile.questions.map((q, i) => ({
          url: `https://gemini.google.com/?q=${encodeURIComponent(q)}`,
          custom_id: `q${i + 1}`,
        })),
        parser: { id: '@olostep/gemini-results' },
      });
      expect(result.value).toMatchObject({ answered: 2, mentioned: 1, enginesAnswered: ['gemini'] });
      expect(result.value.answers.map((a) => [a.question, a.position])).toEqual([
        [profile.questions[0], 1],
        [profile.questions[1], null],
      ]);
      expect(result.value.answers[0]?.sources).toEqual([{ url: 'https://review.dev/y', title: 'Review' }]);
      expect(ctx.ledger.credits).toEqual([
        {
          step: 'aiVisibility',
          endpoint: 'POST /v1/batches (@olostep/gemini-results)',
          credits: 6,
          estimated: false,
        },
      ]);
    });

    test('a missing or unreadable item fails that question alone', async () => {
      const { run } = gemini(
        batchRoutes({
          'GET /batches/b1/items': {
            body: { items: [{ custom_id: 'q1', retrieve_id: 'r1', url: 'https://gemini.google.com/?q=1' }] },
          },
        }),
      );
      const result = await run();
      expect(result).toMatchObject({ ok: true, value: { answered: 1 } });
      if (result.ok)
        expect(result.value.answers[1]).toMatchObject({
          status: 'failed',
          note: 'Gemini didn’t answer in time.',
        });

      const unreadable = gemini(batchRoutes({ 'GET /retrieve': { body: { json_content: '{not json' } } }));
      expect(await unreadable.run()).toMatchObject({ ok: false, error: { state: 'failed' } });
    });

    test('a batch that fails or runs out of time fails every question, with estimated credits', async () => {
      const failedBatch = gemini(
        batchRoutes({ 'GET /batches/b1': { body: { id: 'b1', status: 'failed', credits_consumed: 0 } } }),
      );
      expect(await failedBatch.run()).toMatchObject({ ok: false, error: { state: 'failed' } });

      // A 1 s budget is shorter than one 5 s poll, so the first check is the last.
      const slow = gemini(
        batchRoutes({ 'GET /batches/b1': { body: { id: 'b1', status: 'in_progress' } } }),
        1,
      );
      expect(await slow.run()).toMatchObject({ ok: false, error: { state: 'failed' } });
      expect(slow.calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
        'POST /v1/batches',
        'GET /v1/batches/b1',
      ]);
      expect(slow.ctx.ledger.credits[0]).toMatchObject({ credits: 6, estimated: true });

      // Cancelled while waiting (the Wrapped deadline): the batch still runs, so it is still counted.
      const controller = new AbortController();
      const { client } = testClient(
        batchRoutes({
          'GET /batches/b1': () => {
            controller.abort();
            return { body: { id: 'b1', status: 'in_progress' } };
          },
        }),
      );
      const cancelled = makeCtx({
        olostep: client,
        limits: { aiEngines: ['gemini'] },
        signal: controller.signal,
      });
      expect(await checkAiVisibility(cancelled, profile)).toMatchObject({ ok: false });
      expect(cancelled.ledger.credits).toEqual([expect.objectContaining({ credits: 6, estimated: true })]);
    });
  });

  test('no questions -> skipped; nobody answers -> failed; out of credits -> rethrown', async () => {
    expect(await checkAiVisibility(makeCtx(), { ...profile, questions: [] })).toMatchObject({
      ok: false,
      error: { state: 'skipped' },
    });
    const down = testClient(() => ({ status: 400 })).client;
    expect(await checkAiVisibility(makeCtx({ olostep: down }), profile)).toMatchObject({
      ok: false,
      error: { state: 'failed' },
    });
    const broke = testClient(() => ({ status: 402 })).client;
    await expect(checkAiVisibility(makeCtx({ olostep: broke }), profile)).rejects.toBeInstanceOf(
      OlostepCreditsError,
    );
  });

  test('competitor extraction failing still reports mentions', async () => {
    const { client } = testClient(routes({ 'POST /scrapes': answer('Acme is great') }));
    const result = await checkAiVisibility(
      makeCtx({ olostep: client, llm: fakeLlm({}), limits: { aiEngines: ['chatgpt'] } }),
      profile,
    );
    expect(result).toMatchObject({ ok: true, value: { mentioned: 2, topCompetitors: [] } });
  });

  test('helpers: brands must appear in the text, positions by first appearance', () => {
    expect(
      cleanBrands(
        'Postbox, then Mailgo',
        ['Postbox', 'Invented', 'postbox', 'Acme Mail', 'Mailgo'],
        ['Acme'],
      ),
    ).toEqual(['Postbox', 'Mailgo']);
    expect(positionOf('Postbox, Mailgo, then Acme', ['Acme'], ['Postbox', 'Mailgo', 'Zed'])).toBe(3);
    expect(positionOf('no mention', ['Acme'], ['Postbox'])).toBeNull();
    expect(readSources([{ url: 'https://a.dev', label: 'A' }, { url: 'nope' }], 1)).toEqual([
      { url: 'https://a.dev/', title: 'A' },
    ]);
    expect(topCompetitors([], 5)).toEqual([]);
  });
});

describe('mentions', () => {
  const links = [
    {
      url: 'https://news.dev/acme-launch?utm_source=x',
      title: 'Acme launches v2',
      description: '**Acme** ships | a | table |',
    },
    { url: 'https://news.dev/acme-launch', title: 'Acme launches v2 (dup)' },
    { url: 'https://acme.dev/blog', title: 'Acme blog' },
    { url: 'https://x.com/acme/status/1', title: 'Acme on X' },
    { url: 'https://other.dev/post', title: 'Something else entirely' },
    { url: 'https://g2.dev/acme-review-123', title: 'acme-review-123' },
    { url: 'https://g2.dev/a', title: 'Acme review one' },
    { url: 'https://g2.dev/b', title: 'Acme review two' },
    { url: 'https://g2.dev/c', title: 'Acme review three' },
  ];

  test('filterMentions: relevant, not own site or social, deduped, max 2 per domain, clean snippets', () => {
    const items = filterMentions(links, ['Acme', 'acme.dev'], 'acme.dev');
    expect(items.map((i) => i.url)).toEqual([
      'https://news.dev/acme-launch',
      'https://g2.dev/a',
      'https://g2.dev/b',
    ]);
    expect(items[0]).toMatchObject({ domain: 'news.dev', snippet: null });
  });

  test('findMentions runs the queries and excludes the site and social domains', async () => {
    const { client, calls } = testClient(
      routes({ 'POST /searches': { body: { id: 's1', credits_consumed: 15, result: { links } } } }),
    );
    const ctx = makeCtx({ olostep: client });
    const result = await findMentions(ctx, profile);
    expect(result).toMatchObject({ ok: true, value: { queries: mentionQueries(profile, 'acme.dev', 2026) } });
    expect(calls).toHaveLength(2);
    expect((calls[0]?.body as { exclude_domains: string[]; limit: number }).exclude_domains).toEqual(
      expect.arrayContaining(['acme.dev', 'x.com', 'linkedin.com']),
    );
    expect(ctx.ledger.creditsTotal).toBe(30);
  });

  test('search disabled -> skipped; all searches fail -> failed', async () => {
    expect(await findMentions(makeCtx({ limits: { searchQueries: 0 } }), profile)).toMatchObject({
      ok: false,
      error: { state: 'skipped' },
    });
    const down = testClient(() => ({ status: 500 })).client;
    expect(await findMentions(makeCtx({ olostep: down }), profile)).toMatchObject({
      ok: false,
      error: { state: 'failed' },
    });
  });

  test('queries fall back to the domain without a category', () => {
    expect(mentionQueries({ ...profile, category: null }, 'acme.dev', 2026)[0]).toBe(
      'Acme acme.dev reviews, comparisons and articles',
    );
  });
});
