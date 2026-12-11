import { randomUUID } from 'node:crypto';
import type { Limits } from '../config/limits';
import { err, ok, type Result } from '../result';
import type { StartupSite } from '../validation/url';
import { chooseHook, collectSources, toCard } from './assemble';
import { UsageLedger, type Deps, type StepContext } from './context';
import { STEP_NOTES, isFatalOlostepError, stepFailure, toStepFailure } from './failures';
import { siteLinks } from './parse/urls';
import { checkAiVisibility } from './steps/aiVisibility';
import { crawlSite } from './steps/crawl';
import { discoverSite } from './steps/discover';
import { fetchHomepage } from './steps/homepage';
import { readListingPages } from './steps/listings';
import { findMentions } from './steps/mentions';
import { buildProfile } from './steps/profile';
import { writeRoast } from './steps/roast';
import { countShipped } from './steps/shipped';
import { countThemes, nameWords } from './steps/themes';
import type {
  CreditEntry,
  ProgressEvent,
  StepFailure,
  StepName,
  StepState,
  StepTiming,
  Wrapped,
} from './types';
import { wrappedYear } from './year';

export interface WrappedRequest {
  site: StartupSite;
  /** Optional display name from the founder. */
  name?: string;
  /** X/LinkedIn handle: shown on the card only, never fetched. */
  handle?: string;
  /** Defaults to wrappedYear(now): the current UTC year, or last year in January. */
  year?: number;
  id?: string;
}

export type RunErrorKind = 'auth' | 'credits' | 'unreachable' | 'too_small' | 'not_startup';

/** A run that produced no Wrapped. Credits already spent are still reported. */
export interface RunError {
  kind: RunErrorKind;
  message: string;
  usage: { credits: CreditEntry[]; creditsTotal: number };
}

const RUN_MESSAGES: Record<RunErrorKind, string> = {
  auth: 'This app’s Olostep API key isn’t working. The maintainers have been told.',
  credits: 'This app has run out of Olostep credits for now. Please try again later.',
  unreachable: 'We couldn’t load that website. Check that it’s online and try again.',
  too_small: 'We couldn’t find enough on this site to make a Wrapped yet.',
  not_startup: 'That page doesn’t look like a company or product site.',
};

/** The roast needs a few seconds after the data steps; they stop this long before the deadline. */
const ROAST_RESERVE_MS = 20_000;

/**
 * Runs the whole pipeline. Independent steps run in parallel; every step reports progress; a
 * failed step becomes a card with a friendly note while the rest completes. Only a bad key,
 * an empty credit balance, or a site with nothing to read stops the run.
 */
export async function runWrapped(
  request: WrappedRequest,
  deps: Deps,
  limits: Limits,
  onProgress: (event: ProgressEvent) => void = () => undefined,
): Promise<Result<Wrapped, RunError>> {
  const id = request.id ?? randomUUID();
  const startedAt = deps.now();
  // Durations use one monotonic clock; deps.now() is for dates and can be pinned (demo, tests).
  const started = performance.now();
  const year = request.year ?? wrappedYear(startedAt);
  const logger = deps.logger.child({ jobId: id, domain: request.site.domain });
  const ledger = new UsageLedger();
  const run = new AbortController();
  const deadline = setTimeout(
    () => run.abort(new Error('deadline')),
    limits.deadlineSeconds * 1000 - ROAST_RESERVE_MS,
  );
  const ctx: StepContext = { deps, limits, site: request.site, year, signal: run.signal, ledger, logger };
  const timings: StepTiming[] = [];
  let fatal: RunErrorKind | undefined;

  const stop = (kind: RunErrorKind) => {
    fatal ??= kind;
    run.abort(new Error(kind));
  };
  const emit = (step: StepName, state: StepState) =>
    onProgress({ step, state, at: deps.now().toISOString() });

  async function step<T>(
    name: StepName,
    fn: () => Promise<Result<T, StepFailure>>,
    signal = run.signal,
  ): Promise<Result<T, StepFailure>> {
    if (fatal) return err({ step: name, state: 'skipped', detail: 'run stopped', note: STEP_NOTES[name] });
    emit(name, 'running');
    const stepStarted = performance.now();
    let result: Result<T, StepFailure>;
    try {
      result = await fn();
    } catch (error) {
      if (isFatalOlostepError(error)) stop(error.kind === 'auth' ? 'auth' : 'credits');
      result = err(toStepFailure(name, error, signal));
    }
    const state: StepState = result.ok ? 'done' : result.error.state;
    const durationMs = Math.round(performance.now() - stepStarted);
    timings.push({ step: name, state, durationMs });
    emit(name, state);
    logger.info('step finished', {
      step: name,
      state,
      durationMs,
      detail: result.ok ? undefined : result.error.detail,
    });
    return result;
  }

  const fail = (kind: RunErrorKind): Result<Wrapped, RunError> => {
    clearTimeout(deadline);
    logger.warn('wrapped stopped', { reason: kind, credits: ledger.creditsTotal });
    return err({
      kind,
      message: RUN_MESSAGES[kind],
      usage: { credits: ledger.credits, creditsTotal: ledger.creditsTotal },
    });
  };

  // 1. Homepage and site map in parallel. The homepage decides whether the site is worth more credits.
  const discoverP = step('discover', () => discoverSite(ctx));
  const homepage = await step('homepage', () => fetchHomepage(ctx));
  if (!homepage.ok || homepage.value.markdown.trim().length < limits.minHomepageChars) {
    stop(fatal ?? (homepage.ok ? 'too_small' : 'unreachable'));
    await discoverP;
    return fail(fatal ?? 'unreachable');
  }

  // 2. Profile (name, category, buyer questions) before the expensive steps.
  let notStartup = false;
  const profileResult = await step('profile', async () => {
    const result = await buildProfile(ctx, homepage.value, request.name);
    if (result.ok) return result;
    notStartup = true;
    return err(stepFailure('profile', 'llm says not a startup site'));
  });
  if (!profileResult.ok) {
    stop(fatal ?? (notStartup ? 'not_startup' : 'unreachable'));
    await discoverP;
    return fail(fatal ?? 'unreachable');
  }
  const profile = profileResult.value;

  // 3. Everything else in parallel; the pure steps start as soon as their inputs are ready.
  const crawlP = step('crawl', () => crawlSite(ctx));
  const aiP = step('aiVisibility', () => checkAiVisibility(ctx, profile));
  const mentionsP = step('mentions', () => findMentions(ctx, profile));
  // Listing pages (changelog and blog indexes) are read as soon as discovery has the URLs. The
  // homepage's own links count too: the site map can leave out a whole section on some runs.
  const homepageLinks = siteLinks(homepage.value.markdown, request.site.url, request.site.domain);
  const listingsP = discoverP
    .then((discovery) =>
      readListingPages(ctx, [
        ...(discovery.ok ? discovery.value.urls : []),
        ...(discovery.ok ? discovery.value.sitemapEntries.map((e) => e.loc) : []),
        ...homepageLinks,
      ]),
    )
    .catch((error: unknown) => {
      if (isFatalOlostepError(error)) stop(error.kind === 'auth' ? 'auth' : 'credits');
      return [];
    });
  const shippedP = Promise.all([discoverP, crawlP, listingsP]).then(([discovery, crawl, listings]) =>
    step('shipped', async () => {
      if (!discovery.ok && !crawl.ok) return err(stepFailure('shipped', 'no discovery and no crawl'));
      const data = countShipped({
        year,
        today: deps.now().toISOString().slice(0, 10),
        urls: discovery.ok ? discovery.value.urls : [],
        sitemapEntries: discovery.ok ? discovery.value.sitemapEntries : [],
        pages: [...listings, ...(crawl.ok ? crawl.value.pages : [])],
        listingUrls: listings.map((page) => page.url),
      });
      return data ? ok(data) : err(stepFailure('shipped', 'no dated pages found'));
    }),
  );
  const themesP = crawlP.then((crawl) =>
    step('themes', async () => {
      if (!crawl.ok) return err(stepFailure('themes', 'no crawl', crawl.error.note));
      const data = countThemes(crawl.value.pages, nameWords(profile.name, request.site.label));
      return data ? ok(data) : err(stepFailure('themes', 'not enough words'));
    }),
  );
  const [shipped, words, ai, mentions] = await Promise.all([shippedP, themesP, aiP, mentionsP]);
  clearTimeout(deadline);
  if (fatal) return fail(fatal);

  const cards = {
    shipped: toCard(shipped),
    words: toCard(words),
    ai: toCard(ai),
    mentions: toCard(mentions),
  };

  // 4. The roast, with whatever time is left (at least 10 s).
  const remainingMs = Math.max(
    10_000,
    Math.round(limits.deadlineSeconds * 1000 - (performance.now() - started)),
  );
  const roastSignal = AbortSignal.timeout(remainingMs);
  const roast = await step(
    'roast',
    () => writeRoast({ ...ctx, signal: roastSignal }, { profile, ...cards, year }),
    roastSignal,
  );
  if (fatal) return fail(fatal);

  const allCards = { ...cards, roast: toCard(roast) };
  const wrapped: Wrapped = {
    version: 1,
    id,
    createdAt: startedAt.toISOString(),
    year,
    site: { url: request.site.url, hostname: request.site.hostname, domain: request.site.domain },
    handle: request.handle?.trim() || null,
    profile,
    status: Object.values(allCards).every((card) => card.status === 'ok') ? 'complete' : 'partial',
    cards: allCards,
    hook: chooseHook(profile, cards, year),
    sources: collectSources(cards),
    usage: {
      credits: ledger.credits,
      creditsTotal: ledger.creditsTotal,
      creditsEstimated: ledger.creditsEstimated,
      llm: ledger.llm,
      llmCostUsd: ledger.llmCostUsd,
    },
    timings,
    durationMs: Math.round(performance.now() - started),
  };
  logger.info('wrapped finished', {
    status: wrapped.status,
    credits: wrapped.usage.creditsTotal,
    llmCostUsd: Number(wrapped.usage.llmCostUsd.toFixed(5)),
    durationMs: wrapped.durationMs,
  });
  return ok(wrapped);
}
