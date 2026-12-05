import { z } from 'zod';
import type { AiEngine } from '../../config/limits';
import { COMPETITORS_SYSTEM, competitorsPrompt, competitorsSchema } from '../../llm/prompts/competitors';
import { OlostepError } from '../../olostep/errors';
import { err, ok, type Result } from '../../result';
import { DOCUMENTED_CREDITS, type StepContext } from '../context';
import { ENGINES } from '../engines';
import { isFatalOlostepError } from '../failures';
import { containsName, indexOfName, mentionsStartup, startupAliases } from '../parse/names';
import { isOnDomain, normalizeUrl, stripTracking } from '../parse/urls';
import type { AiVisibilityData, EngineAnswer, Source, StartupProfile, StepFailure } from '../types';

/** The parts of a GEO parser's JSON we use. Engines differ (title vs label), so items are read leniently. */
const parsedAnswerSchema = z.object({
  answer_markdown: z.string(),
  sources: z.array(z.unknown()).nullish(),
  inline_references: z.array(z.unknown()).nullish(),
});
const linkSchema = z.object({
  url: z.string().url(),
  title: z.string().nullish(),
  label: z.string().nullish(),
  text: z.string().nullish(),
});

export function readSources(items: readonly unknown[], max = 8): Source[] {
  const seen = new Set<string>();
  const sources: Source[] = [];
  for (const item of items) {
    const parsed = linkSchema.safeParse(item);
    if (!parsed.success) continue;
    const url = stripTracking(parsed.data.url);
    const key = normalizeUrl(url);
    if (seen.has(key)) continue;
    seen.add(key);
    const title = parsed.data.title ?? parsed.data.label ?? parsed.data.text ?? undefined;
    sources.push(title ? { url, title } : { url });
    if (sources.length >= max) break;
  }
  return sources;
}

/** 1-based rank of the startup among the named products, by first appearance in the answer. */
export function positionOf(
  text: string,
  aliases: readonly string[],
  brands: readonly string[],
): number | null {
  const own = aliases.map((alias) => indexOfName(text, alias)).filter((i) => i >= 0);
  if (own.length === 0) return null;
  const first = Math.min(...own);
  return (
    1 +
    brands.filter((brand) => {
      const index = indexOfName(text, brand);
      return index >= 0 && index < first;
    }).length
  );
}

/** Keeps brands the answer really contains (no hallucinated names), minus the startup itself. */
export function cleanBrands(text: string, brands: readonly string[], aliases: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of brands) {
    const brand = raw.trim();
    const key = brand.toLowerCase();
    if (brand.length < 2 || brand.length > 60 || seen.has(key)) continue;
    if (
      !containsName(text, brand) ||
      mentionsStartup(brand, aliases) ||
      aliases.some((a) => containsName(a, brand))
    )
      continue;
    seen.add(key);
    kept.push(brand);
  }
  return kept.slice(0, 10);
}

export function topCompetitors(
  answers: readonly EngineAnswer[],
  limit = 5,
): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const answer of answers) {
    for (const brand of answer.brands) {
      const key = brand.toLowerCase();
      const entry = counts.get(key) ?? { name: brand, count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

function failureNote(engine: AiEngine, error: unknown): string {
  const label = ENGINES[engine].label;
  if (error instanceof OlostepError && (error.status === 403 || error.code === 'access_restricted')) {
    return `${label} isn’t available yet.`;
  }
  return `${label} didn’t answer in time.`;
}

interface RawAnswer {
  engine: AiEngine;
  question: string;
  text: string;
  sources: Source[];
}

type Outcome = RawAnswer | EngineAnswer;

function failed(engine: AiEngine, question: string, error: unknown): EngineAnswer {
  return {
    engine,
    question,
    status: 'failed',
    mentioned: false,
    position: null,
    brands: [],
    sources: [],
    note: failureNote(engine, error),
  };
}

/** Reads a parser's JSON into an answer, or throws if there is no usable answer. */
function readAnswer(engine: AiEngine, question: string, json: string | null | undefined): RawAnswer {
  let value: unknown = null;
  try {
    value = JSON.parse(json ?? 'null');
  } catch {
    // Unreadable JSON is an unreadable answer, handled below.
  }
  const parsed = parsedAnswerSchema.safeParse(value);
  if (!parsed.success || !parsed.data.answer_markdown.trim())
    throw new Error(`${engine}: empty or unreadable answer`);
  return {
    engine,
    question,
    text: parsed.data.answer_markdown,
    sources: readSources([...(parsed.data.inline_references ?? []), ...(parsed.data.sources ?? [])]),
  };
}

function logFailure(ctx: StepContext, engine: AiEngine, started: number, error: unknown): void {
  if (isFatalOlostepError(error)) throw error;
  ctx.logger.warn('ai engine failed', {
    engine,
    durationMs: Date.now() - started,
    error: error instanceof Error ? error.message : String(error),
  });
}

/** One parser scrape per question, in parallel. */
async function askByScrape(
  ctx: StepContext,
  engine: AiEngine,
  questions: readonly string[],
  budgetMs: number,
): Promise<Outcome[]> {
  const config = ENGINES[engine];
  return Promise.all(
    questions.map(async (question): Promise<Outcome> => {
      const started = Date.now();
      try {
        const response = await ctx.deps.olostep.scrapes.create(
          { url: config.url(question), formats: ['json'], parser: config.parser },
          { signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(budgetMs)]), timeoutMs: budgetMs },
        );
        ctx.ledger.addCredits(
          'aiVisibility',
          `POST /v1/scrapes (${config.parser})`,
          response.credits_consumed,
          DOCUMENTED_CREDITS.parser[engine],
        );
        const answer = readAnswer(engine, question, response.result.json_content);
        ctx.logger.info('ai engine answered', { engine, durationMs: Date.now() - started });
        return answer;
      } catch (error) {
        logFailure(ctx, engine, started, error);
        return failed(engine, question, error);
      }
    }),
  );
}

/**
 * One batch with every question (`custom_id` q1, q2, ...), polled until done or out of time, then
 * each item's JSON read with /v1/retrieve. A question whose item is missing or unreadable fails alone.
 */
async function askByBatch(
  ctx: StepContext,
  engine: AiEngine,
  questions: readonly string[],
  budgetMs: number,
): Promise<Outcome[]> {
  const config = ENGINES[engine];
  const { olostep } = ctx.deps;
  const started = Date.now();
  const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(budgetMs)]);
  const ids = questions.map((_, i) => `q${i + 1}`);
  // A batch that was started is charged even if we stop waiting for it, so it is always recorded.
  let created = false;
  const charge = (reported: number | null | undefined) => {
    created = false;
    ctx.ledger.addCredits(
      'aiVisibility',
      `POST /v1/batches (${config.parser})`,
      reported,
      DOCUMENTED_CREDITS.parser[engine] * questions.length,
    );
  };
  try {
    const batch = await olostep.batches.create(
      {
        items: questions.map((question, i) => ({ url: config.url(question), customId: ids[i] ?? '' })),
        parser: config.parser,
      },
      { signal },
    );
    created = true;
    const { info, timedOut } = await olostep.batches.waitTillDone(batch.id, {
      signal,
      maxWaitMs: Math.max(0, budgetMs - (Date.now() - started)),
    });
    charge(timedOut ? null : info.credits_consumed);
    if (timedOut) throw new Error(`${engine}: batch still ${info.status} after ${budgetMs} ms`);
    if (info.status !== 'completed') throw new Error(`${engine}: batch ${info.status}`);

    const { items } = await olostep.batches.items(batch.id, { signal });
    const outcomes = await Promise.all(
      questions.map(async (question, i): Promise<Outcome> => {
        try {
          const retrieveId = items.find((item) => item.custom_id === ids[i])?.retrieve_id;
          if (!retrieveId) throw new Error(`${engine}: no result for ${ids[i]}`);
          const retrieved = await olostep.retrieve(retrieveId, ['json'], { signal });
          return readAnswer(engine, question, retrieved.json_content);
        } catch (error) {
          logFailure(ctx, engine, started, error);
          return failed(engine, question, error);
        }
      }),
    );
    ctx.logger.info('ai engine answered', { engine, durationMs: Date.now() - started });
    return outcomes;
  } catch (error) {
    if (created) charge(null);
    logFailure(ctx, engine, started, error);
    return questions.map((question) => failed(engine, question, error));
  }
}

/**
 * Asks each engine each buyer question (in parallel, by scrape or by batch as the engine needs),
 * then checks whether the startup is named or cited, and which products are named instead.
 */
export async function checkAiVisibility(
  ctx: StepContext,
  profile: StartupProfile,
): Promise<Result<AiVisibilityData, StepFailure>> {
  const engines = ctx.limits.aiEngines;
  if (profile.questions.length === 0 || engines.length === 0) {
    return err({
      step: 'aiVisibility',
      state: 'skipped',
      detail: 'no questions or engines',
      note: 'We couldn’t work out your category, so we didn’t ask the AI assistants.',
    });
  }

  const budgetMs = ctx.limits.aiTimeoutSeconds * 1000;
  const outcomes = (
    await Promise.all(
      engines.map((engine) =>
        (ENGINES[engine].via === 'batch' ? askByBatch : askByScrape)(
          ctx,
          engine,
          profile.questions,
          budgetMs,
        ),
      ),
    )
  ).flat();

  const raw = outcomes.filter((o): o is RawAnswer => 'text' in o);
  if (raw.length === 0) {
    return err({
      step: 'aiVisibility',
      state: 'failed',
      detail: 'no engine answered',
      note: 'The AI assistants didn’t answer in time.',
    });
  }

  // One LLM call lists the products each answer names. If it fails, mentions still work; competitors stay empty.
  const brandsById = new Map<string, string[]>();
  const extraction = await ctx.deps.llm.generate({
    task: 'competitors',
    system: COMPETITORS_SYSTEM,
    prompt: competitorsPrompt(raw.map((answer, i) => ({ id: String(i), text: answer.text.slice(0, 2_500) }))),
    schema: competitorsSchema,
    maxTokens: 4_000,
    signal: ctx.signal,
  });
  if (extraction.ok) {
    ctx.ledger.addLlm('competitors', extraction.value);
    for (const entry of extraction.value.data.answers) brandsById.set(entry.id, entry.brands);
  } else {
    ctx.logger.warn('competitor extraction failed', { kind: extraction.error.kind });
  }

  const aliases = startupAliases(profile.name, ctx.site.domain);
  const answers: EngineAnswer[] = outcomes.map((outcome) => {
    if (!('text' in outcome)) return outcome;
    const brands = cleanBrands(outcome.text, brandsById.get(String(raw.indexOf(outcome))) ?? [], aliases);
    const cited = outcome.sources.some((source) => isOnDomain(source.url, ctx.site.domain));
    const named = mentionsStartup(outcome.text, aliases);
    return {
      engine: outcome.engine,
      question: outcome.question,
      status: 'answered',
      mentioned: named || cited,
      position: named ? positionOf(outcome.text, aliases, brands) : null,
      brands,
      sources: outcome.sources,
    };
  });

  const answered = answers.filter((a) => a.status === 'answered');
  const enginesAnswered = engines.filter((e) => answered.some((a) => a.engine === e));
  return ok({
    questions: profile.questions,
    answers,
    answered: answered.length,
    mentioned: answered.filter((a) => a.mentioned).length,
    enginesAnswered,
    enginesFailed: engines.filter((e) => !enginesAnswered.includes(e)),
    topCompetitors: topCompetitors(answered),
  });
}
