import { DOCUMENTED_CREDITS, type StepContext } from '../context';
import { isFatalOlostepError } from '../failures';
import { titleFromMarkdown } from '../parse/text';
import { isTranslatedPath } from '../parse/urls';
import type { CrawledPage } from './crawl';
import { classifyUrl } from './shipped';

/**
 * Picks the changelog and blog listing pages from the site's URLs, English only. For each kind, the
 * section with the most pages wins (fly.io: /blog with 221 posts, not /news with 1), and its listing
 * is the section's landing page (`/blog`), or its shortest page when the site has no landing page
 * (zed.dev lists releases at /releases/stable).
 */
export function pickListingPages(urls: readonly string[]): string[] {
  const sections = new Map<
    string,
    { kind: 'changelog' | 'blog'; pages: number; index: string | null; shortest: string }
  >();
  for (const url of urls) {
    if (isTranslatedPath(url)) continue;
    const classified = classifyUrl(url);
    if (!classified || (classified.kind !== 'changelog' && classified.kind !== 'blog')) continue;
    const key = `${classified.kind} ${sectionRoot(url)}`;
    const section = sections.get(key) ?? { kind: classified.kind, pages: 0, index: null, shortest: url };
    section.pages++;
    if (classified.isIndex && (!section.index || url.length < section.index.length)) section.index = url;
    if (url.length < section.shortest.length) section.shortest = url;
    sections.set(key, section);
  }
  const best = new Map<'changelog' | 'blog', { pages: number; url: string }>();
  for (const section of sections.values()) {
    const current = best.get(section.kind);
    if (!current || section.pages > current.pages) {
      best.set(section.kind, { pages: section.pages, url: section.index ?? section.shortest });
    }
  }
  return [...best.values()].map((section) => section.url);
}

/** `https://fly.io/blog/some-post` → `fly.io/blog`: host and first path segment (after a locale). */
function sectionRoot(url: string): string {
  const { hostname, pathname } = new URL(url);
  const parts = pathname.split('/').filter(Boolean);
  const first = /^[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0] ?? '') ? parts.slice(0, 2) : parts.slice(0, 1);
  return `${hostname.replace(/^www\./, '')}/${first.join('/')}`;
}

/**
 * Scrapes the listing pages (1 credit each, at most 2). Their dated entries let "What you shipped"
 * count posts on sites whose post URLs and sitemaps carry no dates. Failures just mean no listing.
 */
export async function readListingPages(ctx: StepContext, urls: readonly string[]): Promise<CrawledPage[]> {
  const pages = await Promise.all(
    pickListingPages(urls).map(async (url): Promise<CrawledPage | null> => {
      try {
        const response = await ctx.deps.olostep.scrapes.create(
          { url, formats: ['markdown'] },
          { signal: ctx.signal },
        );
        ctx.ledger.addCredits(
          'shipped',
          'POST /v1/scrapes (listing)',
          response.credits_consumed,
          DOCUMENTED_CREDITS.scrape,
        );
        // Listings are read in full (up to maxCharsPerListing): long ones come back as a hosted file.
        const result = response.result;
        const full =
          result.markdown_content ||
          (result.size_exceeded && result.markdown_hosted_url
            ? await ctx.deps.olostep.hosted(result.markdown_hosted_url, { signal: ctx.signal })
            : '');
        const markdown = full.slice(0, ctx.limits.maxCharsPerListing);
        return markdown.trim() ? { url, markdown, title: titleFromMarkdown(markdown) } : null;
      } catch (error) {
        if (isFatalOlostepError(error) || ctx.signal.aborted) throw error;
        ctx.logger.warn('listing page failed', { url });
        return null;
      }
    }),
  );
  return pages.filter((page): page is CrawledPage => page !== null);
}
