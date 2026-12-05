import { DOCUMENTED_CREDITS, type StepContext } from '../context';
import { isFatalOlostepError } from '../failures';
import { titleFromMarkdown } from '../parse/text';
import { isTranslatedPath } from '../parse/urls';
import type { CrawledPage } from './crawl';
import { classifyUrl } from './shipped';

/**
 * Picks the changelog and blog listing pages (e.g. `/changelog`, `/blog`) from the site's URLs:
 * the shortest path of each kind, English only.
 */
export function pickListingPages(urls: readonly string[]): string[] {
  const best = new Map<'changelog' | 'blog', string>();
  for (const url of urls) {
    if (isTranslatedPath(url)) continue;
    const classified = classifyUrl(url);
    if (!classified?.isIndex || (classified.kind !== 'changelog' && classified.kind !== 'blog')) continue;
    const current = best.get(classified.kind);
    if (!current || url.length < current.length) best.set(classified.kind, url);
  }
  return [...best.values()];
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
        const markdown = (response.result.markdown_content ?? '').slice(0, ctx.limits.maxCharsPerPage);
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
