import {
  dateFromLastmod,
  dateFromPageText,
  dateFromUrl,
  datesInText,
  lastmodsLookBulk,
  stripDates,
} from '../parse/dates';
import type { SitemapEntry } from '../parse/sitemap';
import { markdownToText, tidyTitle, titleFromUrl } from '../parse/text';
import { isTranslatedPath, normalizeUrl } from '../parse/urls';
import type { DateSource, DatedPage, PageKind, ShippedData } from '../types';
import type { CrawledPage } from './crawl';

/**
 * "What you shipped": pages of each kind dated in the Wrapped year. Pure.
 * Date precedence: a date in the URL (exact), then in the page text, then sitemap lastmod
 * (an "updated" date, ignored when the sitemap was clearly regenerated in bulk).
 */

const LOCALE = '(?:[a-z]{2}(?:-[a-z]{2})?/)?';
const section = (names: string) => new RegExp(`^/${LOCALE}(${names})(?:/(.*))?$`, 'i');

const KINDS: [PageKind, RegExp][] = [
  [
    'changelog',
    section(
      'changelog|change-log|changes|releases?|release-notes|updates|product-updates|whats-new|what-s-new',
    ),
  ],
  ['blog', section('blog|news|articles|posts|stories|insights|journal|press')],
  [
    'docs',
    section(
      'docs|documentation|guides?|api-reference|reference|developers|learn|help|kb|knowledge-base|tutorials',
    ),
  ],
  ['product', section('features?|products?|solutions|platform|integrations?|use-cases')],
];
const SUBDOMAIN_KINDS: Record<string, PageKind> = {
  changelog: 'changelog',
  releases: 'changelog',
  updates: 'changelog',
  blog: 'blog',
  news: 'blog',
  docs: 'docs',
  developers: 'docs',
  help: 'docs',
};

export interface ClassifiedUrl {
  kind: PageKind;
  /** The section's landing page (e.g. `/blog`), a listing rather than a shipped item. */
  isIndex: boolean;
}

export function classifyUrl(url: string): ClassifiedUrl | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const path = parsed.pathname.replace(/\/+$/, '') || '/';
  if (/\/page\/\d+$|\/(tag|tags|category|categories|author|authors)\//i.test(path)) return null;

  const sub = parsed.hostname.toLowerCase().split('.')[0] ?? '';
  const subKind = SUBDOMAIN_KINDS[sub];
  if (subKind) return { kind: subKind, isIndex: path === '/' };

  for (const [kind, pattern] of KINDS) {
    const match = pattern.exec(path);
    if (match) return { kind, isIndex: !match[2] };
  }
  return null;
}

/** A dated entry on a listing page (a changelog or blog index), with its title when we can find one. */
export interface ListingEntry {
  date: string;
  title: string | null;
  /** The entry's own page, when the line links to it. */
  url: string | null;
}

/** The first markdown link target on a line, resolved against the listing page. */
function linkOnLine(line: string, base: string): string | null {
  const href = /\]\(([^)\s]+)/.exec(line)?.[1];
  if (!href) return null;
  try {
    const url = new URL(href, base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Text that is not an entry's title: link and button text ("Read more", "6 more in the full post")
 * and the generic section headings inside a post ("What changed", "What you get").
 */
const JUNK_TITLE =
  /^(read more|learn more|see all|view all|new|updated?|\d+ more\b.*|what(?:['’]s| is)? (?:new|changed|you get|next|it does)|overview|summary|introduction|highlights|improvements|(?:bug )?fixes|changes|other changes|getting started|conclusion)$/i;

function cleanTitle(text: string): string | null {
  const title = tidyTitle(text);
  return title && title.length >= 8 && title.length <= 120 && !JUNK_TITLE.test(title) ? title : null;
}

const HEADING = /^#{1,4}\s/;

/**
 * The title written on an entry's own line. Crawled listings often put a whole entry on one line,
 * with the title as inline HTML (`<h2>Title</h2>`) or a markdown heading after the date, followed
 * by a description and an author link. The rest of the line is used only when it is short and
 * has at most one link, so a description or an author name never becomes a title.
 */
export function titleInLine(line: string): string | null {
  const html = /<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i.exec(line)?.[1];
  if (html) return cleanTitle(html);
  const heading = /(?:^|\s)#{1,4}\s+(.+)$/.exec(line)?.[1];
  if (heading) {
    // `## [Title](url) …`: the link text is the title. `## Title [¶](#anchor)`: drop the anchor link.
    const linked = /^\[([^\]]+)\]\(/.exec(heading)?.[1];
    return cleanTitle(linked ?? heading.replace(/\s*\[[^\]]*\]\([^)]*\)/g, ' '));
  }
  const rest = stripDates(line);
  if ((rest.match(/\]\(/g) ?? []).length > 1 || markdownToText(rest).trim().length > 80) return null;
  return cleanTitle(rest);
}

/** A visible date in the year on a short line: an entry's date on a listing page. */
function entryDate(line: string, year: number, today: string): string | null {
  // A crawled listing can hold a whole entry (title, summary, author) on one line, so allow
  // up to 400 visible characters; longer lines are prose that merely mentions a date.
  if (!line || markdownToText(line).trim().length > 400) return null;
  return datesInText(line).find((d) => d.startsWith(`${year}-`) && d <= today) ?? null;
}

/**
 * Dated entries on a listing page (a changelog or blog index). Each entry runs from its date to the
 * next date. Its title is the rest of the date line, else the first heading after the date, else a
 * heading just before it. Only headings, never plain links: listings put author names in links.
 * The entry's own URL must sit under the listing's section (e.g. /blog/...).
 */
export function listingEntries(markdown: string, year: number, today: string, base: string): ListingEntry[] {
  const lines = markdown.split('\n').map((line) => line.trim());
  const dated = lines.flatMap((line, i) => {
    const date = entryDate(line, year, today);
    return date ? [{ i, date }] : [];
  });
  const anyDate = (line: string) => line.length <= 200 && datesInText(line).length > 0;
  let section = '';
  try {
    section = `${new URL(base).pathname.replace(/\/+$/, '')}/`;
  } catch {
    // keep '' (any link)
  }
  const inSection = (url: string | null) => (url && new URL(url).pathname.startsWith(section) ? url : null);

  const entries: ListingEntry[] = [];
  const seen = new Set<string>();
  dated.forEach(({ i, date }, k) => {
    let end = i + 1;
    while (end < lines.length && end < i + 25 && !anyDate(lines[end] ?? '')) end++;
    const segment = lines.slice(i + 1, end);
    const previousEnd = k > 0 ? (dated[k - 1]?.i ?? 0) + 1 : 0;
    const before = lines.slice(Math.max(previousEnd, i - 4), i).reverse();

    const line = lines[i] ?? '';
    const headingAfter = segment.find((l) => HEADING.test(l));
    const headingBefore = before.find((l) => HEADING.test(l));
    const title =
      titleInLine(line) ??
      (headingAfter ? titleInLine(headingAfter) : null) ??
      (headingBefore ? titleInLine(headingBefore) : null);

    const links = [line, headingAfter ?? '', ...segment].map((l) =>
      inSection(linkOnLine(l.replace(/!\[[^\]]*\]\([^)]*\)/g, ''), base)),
    );
    const url = links.find(Boolean) ?? null;

    // A bare date with nothing after it is a calendar cell, not an entry: knock.app's changelog opens
    // with one date per day of the year (365 "releases", 2026-12-11).
    const bareDate = !/[\p{L}\p{N}]/u.test(markdownToText(stripDates(line)));
    if (bareDate && !title && !url && !segment.some(Boolean)) return;

    const key = `${date} ${title ?? url ?? i}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ date, title, url });
  });
  return entries;
}

export interface ShippedInput {
  year: number;
  /** YYYY-MM-DD; dates after today are ignored. */
  today: string;
  urls: readonly string[];
  sitemapEntries: readonly SitemapEntry[];
  pages: readonly CrawledPage[];
  /**
   * Pages read as listings (lib/pipeline/steps/listings.ts). Usually a section's landing page, but
   * not always: zed.dev lists its releases at /releases/stable, which looks like a single post.
   */
  listingUrls?: readonly string[];
}

const HIGHLIGHT_ORDER: PageKind[] = ['changelog', 'product', 'blog', 'docs'];

/** The kinds counted as shipped. Docs and product pages are still classified, so they are skipped. */
const SHIPPED_KINDS = new Set<PageKind>(['changelog', 'blog']);

export function countShipped(input: ShippedInput): ShippedData | null {
  const { year, today } = input;
  // The same URL can arrive twice (listing scrape and crawl), each cut at the page limit. Keep the
  // copy with more dates in it (more listing entries survived the cut), then the longer one.
  const pages = new Map<string, CrawledPage>();
  const score = (page: CrawledPage) => [datesInText(page.markdown).length, page.markdown.length] as const;
  for (const page of input.pages) {
    const key = normalizeUrl(page.url);
    const existing = pages.get(key);
    const [dates, length] = score(page);
    const [oldDates, oldLength] = existing ? score(existing) : [-1, -1];
    if (dates > oldDates || (dates === oldDates && length > oldLength)) pages.set(key, page);
  }

  const lastmods = new Map<string, string>();
  for (const entry of input.sitemapEntries) {
    const date = dateFromLastmod(entry.lastmod);
    if (date) lastmods.set(normalizeUrl(entry.loc), date);
  }
  const sitemapDatesUsed = !lastmodsLookBulk([...lastmods.values()]);

  const candidates = new Set(
    [...input.urls, ...input.sitemapEntries.map((e) => e.loc), ...input.pages.map((p) => p.url)].map(
      normalizeUrl,
    ),
  );

  const listingUrls = new Set((input.listingUrls ?? []).map(normalizeUrl));
  const counted: DatedPage[] = [];
  let datedAnyYear = 0;
  const listings: Record<'changelog' | 'blog', DatedPage[]> = { changelog: [], blog: [] };
  for (const url of candidates) {
    if (isTranslatedPath(url)) continue;
    const classified = classifyUrl(url);
    // Only changelog entries and blog posts are things shipped. A docs or product page dated this
    // year was usually just *updated* (sitemap lastmod): counting them gave neon.com 925 "shipped"
    // docs pages (2026-12-11).
    if (!classified || !SHIPPED_KINDS.has(classified.kind)) continue;
    const page = pages.get(url);

    if (classified.isIndex || listingUrls.has(url)) {
      if (page && (classified.kind === 'changelog' || classified.kind === 'blog')) {
        for (const entry of listingEntries(page.markdown, year, today, page.url)) {
          listings[classified.kind].push({
            url: entry.url ?? page.url,
            kind: classified.kind,
            date: entry.date,
            dateSource: 'page',
            title: entry.title ?? '',
          });
        }
      }
      continue;
    }

    const options: [string | null, DateSource][] = [
      [dateFromUrl(url), 'url'],
      // Dates in the text of product or docs pages are usually testimonials or "last updated" lines.
      [
        page && (classified.kind === 'blog' || classified.kind === 'changelog')
          ? dateFromPageText(page.markdown, today)
          : null,
        'page',
      ],
      [sitemapDatesUsed ? (lastmods.get(url) ?? null) : null, 'sitemap'],
    ];
    const found = options.find(([date]) => date !== null && date <= today);
    if (!found?.[0]) continue;
    datedAnyYear++;
    if (!found[0].startsWith(`${year}-`)) continue;
    counted.push({
      url,
      kind: classified.kind,
      date: found[0],
      dateSource: found[1],
      title: page?.title ?? titleFromUrl(url),
    });
  }

  // Each section is counted one way only, never both: by its dated post URLs, or by the dated
  // entries on its listing page, whichever finds more (a listing usually shows the whole year).
  const fromListings: DatedPage[] = [];
  for (const kind of ['changelog', 'blog'] as const) {
    const byUrl = counted.filter((page) => page.kind === kind).length;
    if (listings[kind].length > byUrl) {
      for (let i = counted.length - 1; i >= 0; i--) if (counted[i]?.kind === kind) counted.splice(i, 1);
      fromListings.push(...listings[kind]);
    }
  }
  if (datedAnyYear === 0 && fromListings.length === 0) return null;
  const byKind: Record<PageKind, number> = { changelog: 0, blog: 0, docs: 0, product: 0 };
  const byMonth: number[] = Array.from({ length: 12 }, () => 0);
  for (const page of [...counted, ...fromListings]) {
    byKind[page.kind]++;
    const month = Number(page.date.slice(5, 7)) - 1;
    if (month >= 0 && month < 12) byMonth[month] = (byMonth[month] ?? 0) + 1;
  }

  const highlights = [...counted, ...fromListings]
    .filter((entry) => entry.title)
    .sort(
      (a, b) =>
        HIGHLIGHT_ORDER.indexOf(a.kind) - HIGHLIGHT_ORDER.indexOf(b.kind) || b.date.localeCompare(a.date),
    )
    .slice(0, 3);

  return {
    year,
    total: counted.length + fromListings.length,
    estimated: fromListings.length > 0 || counted.some((page) => page.dateSource !== 'url'),
    byKind,
    byMonth,
    listingEntries: fromListings.length,
    highlights,
    urlsScanned: candidates.size,
    sitemapDatesUsed: sitemapDatesUsed && lastmods.size > 0,
  };
}
