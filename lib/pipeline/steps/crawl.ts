import { isFatalOlostepError, stepFailure } from '../failures';
import { MAX_PAGES_PER_CALL } from '../../olostep/defaults';
import { err, ok, type Result } from '../../result';
import { mapLimit } from '../concurrency';
import { DOCUMENTED_CREDITS, type StepContext } from '../context';
import { titleFromMarkdown } from '../parse/text';
import { TRANSLATED_PATH_GLOBS, isTranslatedPath } from '../parse/urls';
import type { StepFailure } from '../types';
import { EXCLUDED_PATHS } from './discover';

export interface CrawledPage {
  url: string;
  markdown: string;
  title: string | null;
}

export interface CrawlResult {
  pages: CrawledPage[];
  /** True when the crawl hit its time limit and we kept what was done. */
  partial: boolean;
}

const RETRIEVE_CONCURRENCY = 10;

/**
 * Crawls the site (1 credit per page) and fetches each page's markdown with /v1/retrieve (free).
 * Olostep stops the crawl at `crawlTimeoutSeconds` and keeps the pages done so far.
 */
export async function crawlSite(ctx: StepContext): Promise<Result<CrawlResult, StepFailure>> {
  const { olostep } = ctx.deps;
  const { maxPages, crawlTimeoutSeconds, maxCharsPerPage } = ctx.limits;
  const call = { signal: ctx.signal };

  const crawl = await olostep.crawls.create(
    {
      startUrl: ctx.site.url,
      maxPages,
      excludeUrls: [...EXCLUDED_PATHS, ...TRANSLATED_PATH_GLOBS],
      timeoutSeconds: crawlTimeoutSeconds,
    },
    call,
  );
  // Olostep's timeout can run ~10 s over; allow a margin before we stop waiting.
  const { info, timedOut } = await olostep.crawls.waitTillDone(crawl.id, {
    ...call,
    maxWaitMs: (crawlTimeoutSeconds + 30) * 1000,
  });
  if (info.status === 'failed') return err(stepFailure('crawl', `crawl ${crawl.id} failed`));

  const listed: { url: string; retrieve_id?: string | null }[] = [];
  let cursor: number | undefined;
  do {
    const page = await olostep.crawls.pages(
      crawl.id,
      { cursor, limit: Math.min(MAX_PAGES_PER_CALL, maxPages) },
      call,
    );
    listed.push(...page.pages);
    cursor = page.pages.length > 0 && typeof page.cursor === 'number' ? page.cursor : undefined;
  } while (cursor !== undefined && listed.length < maxPages);

  const documented = (info.pages_count ?? listed.length) * DOCUMENTED_CREDITS.crawlPage;
  ctx.ledger.addCredits('crawl', 'POST /v1/crawls', info.credits_consumed, documented);

  const english = listed.filter((page) => !isTranslatedPath(page.url));
  const pages = await mapLimit(
    english.slice(0, maxPages),
    RETRIEVE_CONCURRENCY,
    async (page): Promise<CrawledPage | null> => {
      if (!page.retrieve_id) return null;
      try {
        const content = await olostep.retrieve(page.retrieve_id, ['markdown'], call);
        const markdown = (content.markdown_content ?? '').slice(0, maxCharsPerPage);
        return markdown.trim() ? { url: page.url, markdown, title: titleFromMarkdown(markdown) } : null;
      } catch (error) {
        if (isFatalOlostepError(error) || ctx.signal.aborted) throw error;
        ctx.logger.warn('retrieve failed', { url: page.url });
        return null;
      }
    },
  );

  const kept = pages.filter((page): page is CrawledPage => page !== null);
  if (kept.length === 0) return err(stepFailure('crawl', `crawl ${crawl.id} returned no readable pages`));
  return ok({ pages: kept, partial: timedOut || info.status !== 'completed' });
}
