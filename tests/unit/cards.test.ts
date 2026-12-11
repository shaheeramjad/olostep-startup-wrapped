import { describe, expect, test } from 'vitest';
import { chooseHook, collectSources, toCard } from '../../lib/pipeline/assemble';
import { err, ok } from '../../lib/result';
import { siteLinks } from '../../lib/pipeline/parse/urls';
import { pickListingPages } from '../../lib/pipeline/steps/listings';
import {
  classifyUrl,
  countShipped,
  listingEntries,
  titleInLine,
  type ShippedInput,
} from '../../lib/pipeline/steps/shipped';
import { countThemes, nameWords } from '../../lib/pipeline/steps/themes';
import type {
  AiVisibilityData,
  Card,
  ShippedData,
  StartupProfile,
  ThemesData,
} from '../../lib/pipeline/types';

const base: ShippedInput = { year: 2026, today: '2026-12-01', urls: [], sitemapEntries: [], pages: [] };

describe('classifyUrl', () => {
  test.each([
    ['https://acme.dev/changelog', 'changelog', true],
    ['https://acme.dev/changelog/new-api', 'changelog', false],
    ['https://acme.dev/en-gb/releases/v2', 'changelog', false],
    ['https://acme.dev/blog/', 'blog', true],
    ['https://acme.dev/blog/launch', 'blog', false],
    ['https://acme.dev/docs/api/send', 'docs', false],
    ['https://docs.acme.dev/quickstart', 'docs', false],
    ['https://blog.acme.dev/', 'blog', true],
    ['https://acme.dev/features/inbox', 'product', false],
  ])('%s -> %s (index: %s)', (url, kind, isIndex) => expect(classifyUrl(url)).toEqual({ kind, isIndex }));

  test.each([
    'https://acme.dev/pricing',
    'https://acme.dev/blog/page/2',
    'https://acme.dev/blog/tag/x',
    'nope',
  ])('%s is not counted', (url) => expect(classifyUrl(url)).toBeNull());
});

describe('countShipped', () => {
  test('dates from URLs are exact; the total is not estimated', () => {
    const data = countShipped({
      ...base,
      urls: [
        'https://acme.dev/blog/2026/03/04/a',
        'https://acme.dev/blog/2026/05/01/b',
        'https://acme.dev/blog/2025/01/01/old',
        'https://acme.dev/blog/2026/12/31/future',
      ],
    });
    expect(data).toMatchObject({ total: 2, estimated: false, byKind: { blog: 2 } });
    expect(data?.highlights.map((h) => h.title)).toEqual(['B', 'A']);
  });

  test('counts each month, January first', () => {
    const data = countShipped({
      ...base,
      urls: [
        'https://acme.dev/blog/2026/03/04/a',
        'https://acme.dev/blog/2026/03/20/b',
        'https://acme.dev/changelog/2026/11/02/c',
      ],
    });
    expect(data?.byMonth).toEqual([0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
  });

  test('sitemap lastmod counts as an estimate, and is ignored when regenerated in bulk', () => {
    const entries = (date: (i: number) => string) =>
      Array.from({ length: 12 }, (_, i) => ({
        loc: `https://acme.dev/changelog/item-${i}`,
        lastmod: date(i),
      }));
    const real = countShipped({
      ...base,
      sitemapEntries: entries((i) => `2026-${String(i + 1).padStart(2, '0')}-10`),
    });
    expect(real).toMatchObject({ total: 11, estimated: true, sitemapDatesUsed: true });
    const bulk = countShipped({ ...base, sitemapEntries: entries(() => '2026-11-30') });
    expect(bulk).toBeNull();
  });

  test('page-text dates count for posts, not for product or docs pages', () => {
    const page = (url: string) => ({ url, markdown: '# Title\nPublished Mar 3, 2026', title: 'Title' });
    const data = countShipped({
      ...base,
      pages: [
        page('https://acme.dev/blog/x'),
        page('https://acme.dev/features/y'),
        page('https://acme.dev/docs/z'),
      ],
    });
    expect(data).toMatchObject({ total: 1, byKind: { blog: 1, product: 0, docs: 0 } });
  });

  test('docs and product pages are never shipped, even with this year in the URL or sitemap (neon.com)', () => {
    const data = countShipped({
      ...base,
      urls: ['https://acme.dev/docs/2026-03-01-setup', 'https://acme.dev/blog/2026-03-02-launch'],
      sitemapEntries: [
        { loc: 'https://acme.dev/docs/a', lastmod: '2026-05-01' },
        { loc: 'https://acme.dev/docs/b', lastmod: '2026-06-11' },
        { loc: 'https://acme.dev/features/c', lastmod: '2026-07-21' },
        { loc: 'https://acme.dev/blog/d', lastmod: '2026-08-02' },
      ],
    });
    expect(data).toMatchObject({ total: 2, byKind: { blog: 2, changelog: 0, docs: 0, product: 0 } });
  });

  test('a listing read at a non-landing URL counts its entries (zed.dev/releases/stable)', () => {
    const url = 'https://acme.dev/releases/stable';
    const markdown = [
      '1.32.0',
      '',
      'Dec 09, 2026',
      '',
      'Notes',
      '',
      '1.31.0',
      '',
      'Dec 02, 2026',
      '',
      'Notes',
    ].join('\n');
    const input = {
      ...base,
      today: '2026-12-10',
      urls: [url],
      pages: [{ url, markdown, title: 'Releases' }],
    };
    expect(countShipped(input)?.byKind.changelog).toBe(1);
    expect(countShipped({ ...input, listingUrls: [url] })).toMatchObject({
      total: 2,
      listingEntries: 2,
      byKind: { changelog: 2 },
    });
  });

  test('translated pages are skipped (no double counting)', () => {
    const data = countShipped({
      ...base,
      urls: ['https://acme.dev/blog/2026/03/04/a', 'https://acme.dev/de/blog/2026/03/04/a'],
    });
    expect(data?.total).toBe(1);
  });

  test('a listing page counts its dated entries when it finds more than the post URLs', () => {
    const changelog = [
      '- Nov 30, 2026 ## Connect your AI assistant',
      '- Nov 2, 2026 ## Build funnels faster',
      '- Dec 1, 2025 ## Old thing',
    ].join('\n');
    const data = countShipped({
      ...base,
      urls: ['https://acme.dev/changelog/2026-03-01-one'],
      pages: [{ url: 'https://acme.dev/changelog', markdown: changelog, title: null }],
    });
    expect(data).toMatchObject({ total: 2, estimated: true, listingEntries: 2, byKind: { changelog: 2 } });
    expect(data?.highlights[0]).toMatchObject({ title: 'Connect your AI assistant', date: '2026-11-30' });
  });

  test('no dated pages at all -> null (the card says so rather than guessing)', () => {
    expect(countShipped({ ...base, urls: ['https://acme.dev/blog/launch'] })).toBeNull();
  });
});

describe('listingEntries', () => {
  test('title from the line, link resolved against the listing; title from a nearby heading otherwise', () => {
    const md = [
      '- Nov 18, 2026 ## [Server-side tracking explained](/blog/sst)',
      '',
      '### Flexible funnels',
      'September 23, 2026',
      'Read more',
    ].join('\n');
    expect(listingEntries(md, 2026, '2026-12-01', 'https://acme.dev/blog')).toEqual([
      { date: '2026-11-18', title: 'Server-side tracking explained', url: 'https://acme.dev/blog/sst' },
      { date: '2026-09-23', title: 'Flexible funnels', url: null },
    ]);
  });

  test('skips long paragraphs, other years and future dates', () => {
    const md = [
      `A long paragraph that mentions March 3, 2026 ${'word '.repeat(90)}`,
      '2025-01-01 old',
      '2026-12-25 future',
    ].join('\n');
    expect(listingEntries(md, 2026, '2026-12-01', 'https://acme.dev')).toEqual([]);
  });

  test('one-line entries: the inline <h2> is the title, never the description or the author link', () => {
    const md = [
      '- Oct 15, 2026 [![Laravel Cloud](/img.jpg)<h2>Laravel Cloud Integration</h2>Connect in a few clicks.](/changelog/laravel) [CChris Pennington](/humans/chris)',
      '[![Mateusz Wos](/a.jpg)Mateusz Wos](/humans/mateusz)',
      '*   Oct 1, 2026',
      '',
      '## Account Usage API',
    ].join('\n');
    expect(listingEntries(md, 2026, '2026-12-01', 'https://acme.dev/changelog')).toEqual([
      { date: '2026-10-15', title: 'Laravel Cloud Integration', url: 'https://acme.dev/changelog/laravel' },
      { date: '2026-10-01', title: 'Account Usage API', url: null },
    ]);
  });

  test('titleInLine: html heading, markdown heading, or a short rest of line only', () => {
    expect(titleInLine('Nov 2, 2026 <h3 class="x">Funnels v2</h3> long summary')).toBe('Funnels v2');
    expect(titleInLine('- Nov 18, 2026 ## [Server-side tracking explained](/blog/sst)')).toBe(
      'Server-side tracking explained',
    );
    expect(titleInLine('Nov 2, 2026 — Inbound email routing')).toBe('Inbound email routing');
    expect(titleInLine('Nov 2, 2026 [Post](/a) by [Jane Doe](/b)')).toBeNull();
    expect(titleInLine('Nov 2, 2026 6 more in the full post')).toBeNull();
  });

  test('a page seen twice keeps the copy with more dates (both cut at the page limit)', () => {
    const fewer = {
      url: 'https://acme.dev/changelog',
      markdown: '# Changelog\n- Nov 2, 2026 ## One update',
      title: null,
    };
    const more = {
      url: 'https://acme.dev/changelog/',
      markdown: '- Nov 2, 2026 ## One update\n- Oct 2, 2026 ## Two updates',
      title: null,
    };
    expect(countShipped({ ...base, pages: [fewer, more] })?.total).toBe(2);
    expect(countShipped({ ...base, pages: [more, fewer] })?.total).toBe(2);
  });

  test('listingEntries skips a calendar of bare dates, not real entries (knock.app)', () => {
    const calendar = ['Jan 1, 2026', '', 'Jan 2, 2026', '', 'Jan 3, 2026', '', 'Jan 4, 2026'].join('\n');
    const md = `${calendar}\n\n## Workflows v2\nMar 3, 2026\nNew builder for workflows.\n- Apr 2, 2026 ## Inbound`;
    const entries = listingEntries(md, 2026, '2026-12-01', 'https://acme.dev/changelog');
    expect(entries.map((e) => e.date)).toEqual(['2026-01-04', '2026-03-03', '2026-04-02']);
  });

  test('pickListingPages picks the section with the most pages, and its landing page (fly.io, zed.dev)', () => {
    const posts = (base: string, n: number) => Array.from({ length: n }, (_, i) => `${base}/post-${i}`);
    expect(
      pickListingPages([
        'https://acme.dev/news',
        ...posts('https://acme.dev/news', 1),
        'https://acme.dev/blog',
        ...posts('https://acme.dev/blog', 5),
        // No /releases landing page: its shortest page is the listing.
        'https://acme.dev/releases/stable',
      ]),
    ).toEqual(['https://acme.dev/blog', 'https://acme.dev/releases/stable']);
  });

  test('pickListingPages takes the shortest English index of each kind', () => {
    expect(
      pickListingPages([
        'https://acme.dev/blog/x',
        'https://acme.dev/en-gb/blog',
        'https://acme.dev/blog',
        'https://acme.dev/de/changelog',
        'https://acme.dev/changelog',
        'https://acme.dev/docs',
      ]),
    ).toEqual(['https://acme.dev/blog', 'https://acme.dev/changelog']);
  });

  test('homepage links find a changelog the site map missed (zed.dev, 2026-12-11)', () => {
    const homepage = [
      '[Releases](/releases/stable) [Blog](https://zed.dev/blog?ref=nav)',
      '[GitHub](https://github.com/zed-industries/zed) [Docs](<https://docs.zed.dev/> "Docs")',
      '![logo](/logo.webp) [mail](mailto:hi@zed.dev) [Top](#top)',
    ].join('\n');
    const links = siteLinks(homepage, 'https://zed.dev', 'zed.dev');
    expect(links).toEqual([
      'https://zed.dev/releases/stable',
      'https://zed.dev/blog',
      'https://docs.zed.dev/',
      'https://zed.dev/logo.webp',
      'https://zed.dev/',
    ]);
    // The map had blog posts and a blog tag page, but no /releases.
    const map = ['https://zed.dev/blog', 'https://zed.dev/blog/a', 'https://zed.dev/blog/tagged/releases'];
    expect(pickListingPages([...map, ...links])).toEqual([
      'https://zed.dev/blog',
      'https://zed.dev/releases/stable',
    ]);
  });
});

describe('countThemes', () => {
  const page = (body: string) => ({ url: 'https://acme.dev/x', markdown: `Nav link\n${body}`, title: null });

  test('counts real words across pages, without the startup name or site chrome', () => {
    const data = countThemes(
      [
        page('Acme sends emails. Emails everywhere.'),
        page('Webhooks and emails for Acme'),
        page('Emails, webhooks, dedicated IPs'),
        page('Nothing'),
      ],
      nameWords('Acme', 'acme'),
    );
    expect(data?.pagesRead).toBe(4);
    expect(data?.topWords.slice(0, 2)).toEqual([
      { term: 'emails', count: 4, pages: 3 },
      { term: 'webhooks', count: 2, pages: 2 },
    ]);
    expect(data?.topWords.map((w) => w.term)).not.toContain('acme');
    expect(data?.topWords.map((w) => w.term)).not.toContain('nav');
  });

  test('a word on one page only does not count on a multi-page site', () => {
    const plain = (markdown: string) => ({ url: 'https://acme.dev/x', markdown, title: null });
    expect(countThemes([plain('rocket rocket rocket'), plain('a'), plain('b')], new Set())).toBeNull();
  });

  test('nameWords splits names and domain labels', () => {
    expect([...nameWords('Cal.com', 'cal')]).toEqual(['cal', 'com']);
  });
});

describe('assemble', () => {
  const profile: StartupProfile = {
    name: 'Acme',
    category: null,
    audience: null,
    oneLiner: null,
    questions: [],
    origin: 'llm',
  };
  const shipped = (total: number, estimated = true): Card<ShippedData> => ({
    status: 'ok',
    data: {
      year: 2026,
      total,
      estimated,
      byKind: { changelog: total, blog: 0, docs: 0, product: 0 },
      listingEntries: 0,
      highlights: [],
      urlsScanned: 1,
      sitemapDatesUsed: false,
    },
  });
  const ai: Card<AiVisibilityData> = {
    status: 'ok',
    data: {
      questions: ['q'],
      answers: [
        {
          engine: 'chatgpt',
          question: 'q',
          status: 'answered',
          mentioned: true,
          position: 1,
          brands: [],
          sources: [{ url: 'https://s.dev', title: 'S' }],
        },
      ],
      answered: 3,
      mentioned: 2,
      enginesAnswered: ['chatgpt'],
      enginesFailed: [],
      topCompetitors: [],
    },
  };
  const words: Card<ThemesData> = {
    status: 'ok',
    data: { pagesRead: 3, topWords: [{ term: 'emails', count: 40, pages: 3 }], topPhrases: [] },
  };
  const none = { status: 'unavailable', note: 'n' } as const;

  test('hook priority: shipped (3+), AI ratio, top word, name', () => {
    expect(chooseHook(profile, { shipped: shipped(44), words, ai }, 2026)).toEqual({
      value: '44',
      label: 'things shipped in 2026',
      approximate: true,
    });
    expect(chooseHook(profile, { shipped: shipped(2), words, ai }, 2026)).toEqual({
      value: '2/3',
      label: 'AI answers that mention you',
      approximate: false,
    });
    expect(chooseHook(profile, { shipped: none, words, ai: none }, 2026).value).toBe('“emails”');
    expect(chooseHook(profile, { shipped: none, words: none, ai: none }, 2026)).toEqual({
      value: 'Acme',
      label: 'Wrapped 2026',
      approximate: false,
    });
  });

  test('sources are collected per card, without duplicates', () => {
    const sources = collectSources({
      shipped: none,
      ai: { ...ai, data: { ...ai.data, answers: [...ai.data.answers, ...ai.data.answers] } },
      mentions: none,
    });
    expect(sources).toEqual([{ card: 'ai', url: 'https://s.dev', title: 'S' }]);
  });

  test('toCard keeps the friendly note of a failed step', () => {
    expect(toCard(ok(1))).toEqual({ status: 'ok', data: 1 });
    expect(toCard(err({ step: 'crawl', state: 'failed', detail: 'x', note: 'Friendly.' }))).toEqual({
      status: 'unavailable',
      note: 'Friendly.',
    });
  });
});
