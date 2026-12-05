import { err, ok, type Result } from '../../result';
import { DOCUMENTED_CREDITS, type StepContext } from '../context';
import { stepFailure } from '../failures';
import type { StepFailure } from '../types';

export interface Homepage {
  markdown: string;
  title: string | null;
}

/** Scrapes the homepage as markdown (1 credit). It feeds the profile, and tells us if the site is too small. */
export async function fetchHomepage(ctx: StepContext): Promise<Result<Homepage, StepFailure>> {
  const response = await ctx.deps.olostep.scrapes.create(
    { url: ctx.site.url, formats: ['markdown'] },
    { signal: ctx.signal },
  );
  ctx.ledger.addCredits('homepage', 'POST /v1/scrapes', response.credits_consumed, DOCUMENTED_CREDITS.scrape);

  const status = response.result.page_metadata?.status_code;
  if (typeof status === 'number' && status >= 400) {
    return err(stepFailure('homepage', `homepage returned HTTP ${status}`));
  }
  const markdown = (response.result.markdown_content ?? '').slice(0, ctx.limits.maxCharsPerPage);
  return ok({ markdown, title: response.result.page_metadata?.title?.trim() || null });
}
