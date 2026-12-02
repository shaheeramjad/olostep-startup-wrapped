import { isFatalOlostepError, stepFailure } from '../failures';
import { err, ok, type Result } from '../../result';
import { DOCUMENTED_CREDITS, type StepContext } from '../context';
import { isOnDomain } from '../parse/urls';
import { parseSitemap, pickChildSitemaps, sitemapsFromRobots, type SitemapEntry } from '../parse/sitemap';
import type { StepFailure } from '../types';

export interface Discovery {
  /** Every URL on the site that Olostep's map found (same domain only). */
  urls: string[];
  /** Sitemap entries with their lastmod, from the root sitemap or its most relevant children. */
  sitemapEntries: SitemapEntry[];
  sitemapsRead: string[];
}

/**
 * Paths that never count as shipped work, in the crawl endpoint's glob syntax. Not sent to
 * /v1/maps: with `exclude_urls` it returned 404 on a site it maps fine without them
 * (OLOSTEP_FEEDBACK.md); "What you shipped" ignores these paths anyway when classifying.
 */
export const EXCLUDED_PATHS = [
  '/legal/**',
  '/privacy**',
  '/terms**',
  '/cookie**',
  '/careers/**',
  '/jobs/**',
  '/login**',
  '/signup**',
  '/sign-in**',
  '/sign-up**',
  '/auth/**',
  '/tag/**',
  '/tags/**',
  '/author/**',
  '/authors/**',
  '/cdn-cgi/**',
];

/** Most sitemap entries we keep (a 14 MB sitemap had 11,071). */
const MAX_SITEMAP_ENTRIES = 50_000;

/**
 * Lists the site's URLs (map) and reads sitemap dates. Sitemaps come from robots.txt (falling
 * back to /sitemap.xml) and are read most relevant first, within `maxSitemaps` + 1 reads.
 * Sitemaps are optional: a missing or unreadable one just means fewer dates.
 */
export async function discoverSite(ctx: StepContext): Promise<Result<Discovery, StepFailure>> {
  const { olostep } = ctx.deps;
  const call = { signal: ctx.signal };

  /** Scrapes a document (1 credit); large ones come back as a hosted file, which we download. */
  const readDocument = async (url: string, format: 'html' | 'text', label: string): Promise<string> => {
    const response = await olostep.scrapes.create({ url, formats: [format] }, call);
    ctx.ledger.addCredits(
      'discover',
      `POST /v1/scrapes (${label})`,
      response.credits_consumed,
      DOCUMENTED_CREDITS.scrape,
    );
    const result = response.result;
    const inline = format === 'html' ? result.html_content : (result.text_content ?? result.markdown_content);
    if (inline) return inline;
    const hosted =
      format === 'html' ? result.html_hosted_url : (result.text_hosted_url ?? result.markdown_hosted_url);
    return result.size_exceeded && hosted ? olostep.hosted(hosted, call) : '';
  };

  const nonFatal = async <T>(what: string, fallback: T, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (error) {
      if (isFatalOlostepError(error) || ctx.signal.aborted) throw error;
      ctx.logger.warn(`${what} failed`, { error: error instanceof Error ? error.message : String(error) });
      return fallback;
    }
  };

  const readSitemaps = async (): Promise<{ entries: SitemapEntry[]; read: string[] }> => {
    const robots = await nonFatal('robots.txt', '', () =>
      readDocument(`${ctx.site.url}/robots.txt`, 'text', 'robots.txt'),
    );
    const listed = sitemapsFromRobots(robots, ctx.site.domain);
    let queue = pickChildSitemaps(
      listed.length > 0 ? listed : [`${ctx.site.url}/sitemap.xml`],
      ctx.site.domain,
      Infinity,
    );
    const seen = new Set<string>();
    const read: string[] = [];
    const entries: SitemapEntry[] = [];
    const budget = ctx.limits.maxSitemaps + 1;

    while (queue.length > 0 && read.length < budget && entries.length < MAX_SITEMAP_ENTRIES) {
      const next = queue.shift() as string;
      if (seen.has(next)) continue;
      seen.add(next);
      read.push(next);
      const parsed = parseSitemap(await nonFatal('sitemap', '', () => readDocument(next, 'html', 'sitemap')));
      if (parsed.kind === 'urlset')
        entries.push(...parsed.entries.slice(0, MAX_SITEMAP_ENTRIES - entries.length));
      if (parsed.kind === 'index') {
        queue = pickChildSitemaps(
          [...queue, ...parsed.sitemaps.filter((url) => !seen.has(url))],
          ctx.site.domain,
          Infinity,
        );
      }
    }
    return { entries, read };
  };

  const readMap = () =>
    nonFatal<string[] | null>('map', null, async () => {
      const map = await olostep.maps.create({ url: ctx.site.url, includeSubdomain: false }, call);
      ctx.ledger.addCredits(
        'discover',
        'POST /v1/maps',
        map.credits_consumed,
        DOCUMENTED_CREDITS.map(map.urls.length),
      );
      return map.urls;
    });

  const [mapUrls, sitemaps] = await Promise.all([readMap(), readSitemaps()]);
  if (mapUrls === null && sitemaps.entries.length === 0) {
    return err(stepFailure('discover', 'map failed and no sitemap entries'));
  }
  const urls = [...new Set((mapUrls ?? []).filter((url) => isOnDomain(url, ctx.site.domain)))];
  const entries = sitemaps.entries.filter((entry) => isOnDomain(entry.loc, ctx.site.domain));
  return ok({ urls, sitemapEntries: entries, sitemapsRead: sitemaps.read });
}
