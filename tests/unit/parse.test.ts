import { describe, expect, test } from 'vitest';
import {
  dateFromLastmod,
  dateFromPageText,
  dateFromUrl,
  datesInText,
  lastmodsLookBulk,
  stripDates,
} from '../../lib/pipeline/parse/dates';
import { containsName, indexOfName, mentionsStartup, startupAliases } from '../../lib/pipeline/parse/names';
import { parseSitemap, pickChildSitemaps, sitemapsFromRobots } from '../../lib/pipeline/parse/sitemap';
import {
  bigrams,
  cleanSnippet,
  markdownToText,
  removeBoilerplate,
  titleFromMarkdown,
  titleFromUrl,
  looksLikeMarkup,
  tokenize,
} from '../../lib/pipeline/parse/text';
import { isOnDomain, isTranslatedPath, normalizeUrl, stripTracking } from '../../lib/pipeline/parse/urls';

describe('sitemaps', () => {
  test('raw urlset (as Olostep returns it inside its XML viewer)', () => {
    const html = `<div id="webkit-xml-viewer-source-xml"><urlset><url>
<loc>https://acme.dev/changelog/a&amp;b</loc>
<lastmod>2026-11-04T00:00:00.000Z</lastmod>
</url><url><loc><![CDATA[https://acme.dev/blog/x]]></loc></url></urlset></div>`;
    expect(parseSitemap(html)).toEqual({
      kind: 'urlset',
      entries: [
        { loc: 'https://acme.dev/changelog/a&b', lastmod: '2026-11-04T00:00:00.000Z' },
        { loc: 'https://acme.dev/blog/x' },
      ],
    });
  });

  test('sitemap index as XML, or rendered as an HTML list of links', () => {
    expect(
      parseSitemap(
        '<sitemapindex><sitemap><loc>https://acme.dev/blog/sitemap.xml</loc></sitemap></sitemapindex>',
      ),
    ).toEqual({
      kind: 'index',
      sitemaps: ['https://acme.dev/blog/sitemap.xml'],
    });
    const rendered =
      '<h1>XML sitemap index</h1><ul><li><a href="https://acme.dev/changelog/sitemap.xml">x</a></li></ul>';
    expect(parseSitemap(rendered)).toEqual({
      kind: 'index',
      sitemaps: ['https://acme.dev/changelog/sitemap.xml'],
    });
  });

  test('urlset rendered as an HTML list of page links (no dates)', () => {
    const rendered =
      '<h1>XML sitemap</h1><ul><li><a href="https://acme.dev/a">a</a></li><li><a href="https://acme.dev/b">b</a></li></ul>';
    expect(parseSitemap(rendered)).toEqual({
      kind: 'urlset',
      entries: [{ loc: 'https://acme.dev/a' }, { loc: 'https://acme.dev/b' }],
    });
  });

  test('nothing usable', () => {
    expect(parseSitemap('')).toEqual({ kind: 'none' });
    expect(parseSitemap('<html><body>Not found</body></html>')).toEqual({ kind: 'none' });
  });

  test('child sitemaps: same site only, changelog and blog first', () => {
    const picked = pickChildSitemaps(
      [
        'https://acme.dev/pages.xml',
        'https://other.dev/blog.xml',
        'https://acme.dev/blog/sitemap.xml',
        'https://docs.acme.dev/sitemap.xml',
        'https://acme.dev/changelog.xml',
        'nope',
      ],
      'acme.dev',
      3,
    );
    expect(picked).toEqual([
      'https://acme.dev/changelog.xml',
      'https://acme.dev/blog/sitemap.xml',
      'https://docs.acme.dev/sitemap.xml',
    ]);
  });

  test('robots.txt Sitemap lines, same site only', () => {
    const robots =
      'User-agent: *\nDisallow: /admin\nSitemap: https://acme.dev/sitemap.xml\nsitemap:https://docs.acme.dev/s.xml\nSitemap: https://cdn.other.com/s.xml\n';
    expect(sitemapsFromRobots(robots, 'acme.dev')).toEqual([
      'https://acme.dev/sitemap.xml',
      'https://docs.acme.dev/s.xml',
    ]);
  });
});

describe('dates', () => {
  test.each([
    ['https://acme.dev/blog/2026/03/12/launch', '2026-03-12'],
    ['https://acme.dev/2026/03/launch', '2026-03-01'],
    ['https://acme.dev/changelog/2026-11-04-funnels', '2026-11-04'],
    ['https://acme.dev/blog/launch-week', null],
    ['https://acme.dev/2026/13/x', null],
    ['https://acme.dev/release-20261', null],
    ['not a url', null],
  ])('dateFromUrl(%s) = %s', (url, expected) => expect(dateFromUrl(url)).toBe(expected));

  test('lastmod values', () => {
    expect(dateFromLastmod('2026-11-04T00:00:00.000Z')).toBe('2026-11-04');
    expect(dateFromLastmod(' 2026-02-30 ')).toBeNull();
    expect(dateFromLastmod(undefined)).toBeNull();
  });

  test('dates written in text, in order', () => {
    expect(datesInText('Nov 18, 2026 then 3 March 2026 and 2026-01-05; also September 9th, 2026')).toEqual([
      '2026-11-18',
      '2026-03-03',
      '2026-01-05',
      '2026-09-09',
    ]);
    expect(datesInText('February 30, 2026 is not a date')).toEqual([]);
  });

  test('page date: first date near the top, ignoring the future', () => {
    expect(dateFromPageText('# Post\nPublished Dec 24, 2026\nUpdated Jan 2, 2026', '2026-12-01')).toBe(
      '2026-01-02',
    );
    expect(dateFromPageText('x'.repeat(2000) + ' 2026-01-01', '2026-12-01')).toBeNull();
  });

  test('stripDates removes every written date', () => {
    expect(stripDates('Nov 2, 2026 ## Funnels (2026-11-02)').replace(/\s+/g, ' ').trim()).toBe(
      '## Funnels ( )',
    );
  });

  test('bulk-regenerated sitemaps are detected', () => {
    expect(lastmodsLookBulk(Array(9).fill('2026-01-01'))).toBe(false);
    expect(
      lastmodsLookBulk([
        ...Array(6).fill('2026-01-01'),
        '2026-02-01',
        '2026-03-01',
        '2026-04-01',
        '2026-05-01',
      ]),
    ).toBe(true);
    expect(
      lastmodsLookBulk(Array.from({ length: 12 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`)),
    ).toBe(false);
  });
});

describe('names', () => {
  test('whole words only, case-insensitive, works next to punctuation', () => {
    expect(containsName('Try Linear today', 'Linear')).toBe(true);
    expect(containsName('grows linearly', 'Linear')).toBe(false);
    expect(containsName('Book with Cal.com.', 'Cal.com')).toBe(true);
    expect(containsName('acal.com', 'cal.com')).toBe(false);
    expect(containsName('Ünïcode Brand rocks', 'ünïcode brand')).toBe(true);
    expect(indexOfName('a b c', 'x')).toBe(-1);
    expect(indexOfName('x', 'x')).toBe(-1);
  });

  test('aliases are the name and the domain', () => {
    const aliases = startupAliases(' Resend ', 'resend.com');
    expect(aliases).toEqual(['Resend', 'resend.com']);
    expect(mentionsStartup('see resend.com/docs', aliases)).toBe(true);
    expect(mentionsStartup('nothing here', aliases)).toBe(false);
  });
});

describe('urls', () => {
  test('normalizeUrl drops www, query, hash and trailing slash', () => {
    expect(normalizeUrl('https://www.Acme.dev/Blog/?a=1#x')).toBe('https://acme.dev/Blog');
    expect(normalizeUrl('https://acme.dev')).toBe('https://acme.dev/');
    expect(normalizeUrl('nope')).toBe('nope');
  });
  test('stripTracking removes utm and click ids only', () => {
    expect(stripTracking('https://a.dev/x?utm_source=chatgpt.com&id=3&fbclid=z')).toBe(
      'https://a.dev/x?id=3',
    );
    expect(stripTracking('nope')).toBe('nope');
  });
  test('isOnDomain matches the domain and subdomains', () => {
    expect(isOnDomain('https://www.acme.dev/a', 'acme.dev')).toBe(true);
    expect(isOnDomain('https://docs.acme.dev', 'acme.dev')).toBe(true);
    expect(isOnDomain('https://notacme.dev', 'acme.dev')).toBe(false);
    expect(isOnDomain('nope', 'acme.dev')).toBe(false);
  });
  test.each([
    ['https://acme.dev/pt-BR/features', true],
    ['https://acme.dev/de/blog/x', true],
    ['https://acme.dev/zh-hant', true],
    ['https://acme.dev/en/blog', false],
    ['https://acme.dev/docs/x', false],
    ['https://acme.dev/ai/agents', false],
    ['nope', false],
  ])('isTranslatedPath(%s) = %s', (url, expected) => expect(isTranslatedPath(url)).toBe(expected));
});

describe('text', () => {
  test('markdownToText keeps link text, drops code, images, urls and html', () => {
    const text = markdownToText(
      '# Title\n[Docs](https://x.dev) ![logo](a.png) `code` <b>bold</b>\n```\nblock\n```\nsee https://x.dev',
    );
    expect(text.replace(/\s+/g, ' ').trim()).toBe('Title Docs bold see');
  });

  test('removeBoilerplate drops lines repeated on half the pages', () => {
    const pages = ['Nav\nAlpha', 'Nav\nBeta', 'Nav\nGamma', 'Footer\nDelta'];
    expect(removeBoilerplate(pages)).toEqual(['Alpha', 'Beta', 'Gamma', 'Footer\nDelta']);
    expect(removeBoilerplate(['a', 'a'])).toEqual(['a', 'a']);
  });

  test('tokenize: lowercase, unicode, no stopwords, no apostrophes, no excluded words', () => {
    expect(tokenize("Don't send Emails: Acme's calendário API!", new Set(['acme']))).toEqual([
      'send',
      'emails',
      'calendário',
      'api',
    ]);
  });

  test('bigrams stay within a sentence and skip stopwords', () => {
    expect(bigrams('Send emails fast. Webhooks the best, dedicated IPs')).toEqual([
      'send emails',
      'emails fast',
      'dedicated ips',
    ]);
  });

  test('cookie-banner class names and other markup are not words (railway.com, 2026-12-09)', () => {
    for (const word of ['osano-cm-toggle', 'osano', 'onetrust-pc-btn', 'cky-consent', 'btn-lg-primary'])
      expect(looksLikeMarkup(word)).toBe(true);
    for (const word of ['end-to-end', 'state-of-the-art', 'built-in', 'real-time', 'deploy', 'cmplzish'])
      expect(looksLikeMarkup(word)).toBe(false);
    const banner = 'osano-cm-toggle switch osano-cm-toggle input. Deploy services, end-to-end.';
    expect(tokenize(banner)).toEqual(['switch', 'input', 'deploy', 'services', 'end-to-end']);
    expect(bigrams(banner)).toEqual(['deploy services']);
  });

  test('titles from URLs and markdown', () => {
    expect(titleFromUrl('https://acme.dev/changelog/account-usage_api.html')).toBe('Account usage api');
    expect(titleFromUrl('https://acme.dev/')).toBe('https://acme.dev/');
    expect(titleFromMarkdown('text\n## [Funnels](https://x) ##\nmore')).toBe('Funnels');
    expect(titleFromMarkdown('no heading')).toBeNull();
  });

  test('cleanSnippet makes plain, short text', () => {
    expect(cleanSnippet('| A | B |\n| --- | --- |\n**Resend** is great...')).toBe('A B Resend is great…');
    expect(cleanSnippet('short')).toBeNull();
    const long = cleanSnippet('word '.repeat(100), 50);
    expect(long?.endsWith('…')).toBe(true);
    expect((long ?? '').length).toBeLessThanOrEqual(51);
  });
});
