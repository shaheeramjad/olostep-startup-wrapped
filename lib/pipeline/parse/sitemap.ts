/**
 * Parses a sitemap as Olostep's scrape returns it (`formats: ["html"]`).
 *
 * Observed 2026-12-01: a `<urlset>` comes back as the raw XML inside a viewer wrapper, so
 * `<loc>`/`<lastmod>` survive. A `<sitemapindex>` comes back rendered as an HTML list of links
 * ("XML sitemap index"), so we read its `href`s. Both forms are handled.
 */

export interface SitemapEntry {
  loc: string;
  /** Raw lastmod value, if any. */
  lastmod?: string;
}

export type ParsedSitemap =
  { kind: 'urlset'; entries: SitemapEntry[] } | { kind: 'index'; sitemaps: string[] } | { kind: 'none' };

const decode = (value: string) =>
  value
    .trim()
    .replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");

const tag = (block: string, name: string) => {
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return match?.[1] ? decode(match[1]) : undefined;
};

export function parseSitemap(content: string): ParsedSitemap {
  const urlBlocks = content.match(/<url>[\s\S]*?<\/url>/gi) ?? [];
  if (urlBlocks.length > 0) {
    const entries: SitemapEntry[] = [];
    for (const block of urlBlocks) {
      const loc = tag(block, 'loc');
      if (!loc) continue;
      const lastmod = tag(block, 'lastmod');
      entries.push(lastmod ? { loc, lastmod } : { loc });
    }
    return { kind: 'urlset', entries };
  }

  const indexBlocks = content.match(/<sitemap>[\s\S]*?<\/sitemap>/gi) ?? [];
  const fromXml = indexBlocks.map((block) => tag(block, 'loc')).filter((loc): loc is string => Boolean(loc));
  const fromHtml = [...content.matchAll(/href="([^"]+)"/gi)]
    .map((m) => decode(m[1] ?? ''))
    .filter((href) => /^https?:\/\//i.test(href) && /sitemap|\.xml(\?|$)/i.test(href));
  const sitemaps = [...new Set([...fromXml, ...fromHtml])];
  if (sitemaps.length > 0) return { kind: 'index', sitemaps };

  // A urlset rendered as a list of page links: URLs without dates (observed on plausible.io).
  const pages = [...content.matchAll(/href="(https?:\/\/[^"]+)"/gi)].map((m) => decode(m[1] ?? ''));
  return pages.length > 0
    ? { kind: 'urlset', entries: [...new Set(pages)].map((loc) => ({ loc })) }
    : { kind: 'none' };
}

/** Child sitemaps most likely to hold shipped work, in priority order. */
const PRIORITY: RegExp[] = [
  /changelog|release|whats-?new|updates/i,
  /blog|news|posts|articles/i,
  /docs|guides|documentation/i,
  /product|feature|integration/i,
];

/** `Sitemap:` lines from robots.txt, on the same site only. */
export function sitemapsFromRobots(robots: string, domain: string): string[] {
  const found = [...robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1] ?? '');
  return [...new Set(found)].filter((url) => {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === domain || host.endsWith(`.${domain}`);
    } catch {
      return false;
    }
  });
}

/** Picks up to `max` sitemaps on the same domain, most relevant first; generic ones last (stable order). */
export function pickChildSitemaps(sitemaps: readonly string[], domain: string, max: number): string[] {
  const sameSite = sitemaps.filter((url) => {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === domain || host.endsWith(`.${domain}`);
    } catch {
      return false;
    }
  });
  const score = (url: string) => {
    const index = PRIORITY.findIndex((pattern) => pattern.test(url));
    return index === -1 ? PRIORITY.length : index;
  };
  return [...sameSite].sort((a, b) => score(a) - score(b)).slice(0, max);
}
