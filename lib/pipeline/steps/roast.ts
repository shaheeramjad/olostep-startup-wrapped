import { MODERATION_SYSTEM, moderationPrompt, moderationSchema } from '../../llm/prompts/moderation';
import {
  PREDICTION_MAX_CHARS,
  ROAST_MAX_CHARS,
  ROAST_SYSTEM,
  roastPrompt,
  roastSchema,
} from '../../llm/prompts/roast';
import { ok, type Result } from '../../result';
import type { StepContext } from '../context';
import { containsName } from '../parse/names';
import type {
  AiVisibilityData,
  Card,
  MentionsData,
  RoastData,
  ShippedData,
  StartupProfile,
  StepFailure,
  ThemesData,
} from '../types';

export interface RoastInput {
  profile: StartupProfile;
  shipped: Card<ShippedData>;
  words: Card<ThemesData>;
  ai: Card<AiVisibilityData>;
  mentions: Card<MentionsData>;
  year: number;
}

/** The only facts the LLM sees. No URLs, no people, no competitor names. */
export function buildRoastFacts(input: RoastInput): Record<string, unknown> {
  const { profile, shipped, words, ai, mentions, year } = input;
  const facts: Record<string, unknown> = { startup: profile.name, year };
  if (profile.category) facts.category = profile.category;
  if (profile.oneLiner) facts.whatItDoes = profile.oneLiner;
  if (shipped.status === 'ok') {
    // Only counts above zero: a zero means "we found no dated pages of this kind", not "they wrote none".
    const { byKind } = shipped.data;
    facts.shippedThisYear = {
      total: shipped.data.total,
      approximate: shipped.data.estimated,
      ...(byKind.changelog > 0 ? { changelogEntries: byKind.changelog } : {}),
      ...(byKind.blog > 0 ? { blogPosts: byKind.blog } : {}),
      latestTitles: shipped.data.highlights.map((h) => h.title),
    };
  }
  if (words.status === 'ok') {
    facts.mostUsedWords = words.data.topWords.slice(0, 5).map((w) => ({ word: w.term, times: w.count }));
    facts.favouritePhrases = words.data.topPhrases.slice(0, 3).map((p) => p.term);
  }
  if (ai.status === 'ok') {
    facts.aiAssistants = { answersMentioningYou: ai.data.mentioned, answersTotal: ai.data.answered };
  }
  if (mentions.status === 'ok') facts.articlesFoundAboutYou = mentions.data.items.length;
  return facts;
}

/** Banned topics and words. A deterministic net under the prompt rules and the moderation call. */
const BANNED =
  /\b(fuck|shit|damn|hell|crap|bitch|ass|sex\w*|porn|drunk|booze|alcohol|drugs?|cocaine|weed|die|died|death|dead|kill\w*|suicid\w*|murder|gun|war|nazi|hitler|politic\w*|trump|biden|religio\w*|god|jesus|church|cancer|disease|sick|covid|racis\w*|racial|gay|lesbian|trans|gender|layoff\w*|fired|bankrupt\w*|broke|funding|investors?|vcs?|lawsuit|sued|scam|fraud|ugly|fat|stupid|idiot|dumb|loser|founders?|ceo|cto|employees?|staff|intern)\b/i;

/** Reason the output is unusable, or null if it passes. */
export function checkRoast(
  output: { roast: string; prediction: string },
  facts: Record<string, unknown>,
  otherNames: readonly string[],
): string | null {
  const { roast, prediction } = output;
  const both = `${roast} ${prediction}`;
  if (roast.length < 15 || roast.length > ROAST_MAX_CHARS) return 'roast length';
  if (!/^In 2027,/.test(prediction) || prediction.length > PREDICTION_MAX_CHARS) return 'prediction format';
  if (BANNED.test(both)) return 'a banned word or topic';
  if (/https?:|www\.|@\w|#\w/i.test(both)) return 'a link, handle or hashtag';
  const shipped = facts.shippedThisYear as { total?: number; approximate?: boolean } | undefined;
  if (shipped?.approximate && shipped.total !== undefined) {
    const exact = new RegExp(
      `(?<!(about|around|nearly|roughly|some|over|almost|~)\\s*)\\b${shipped.total}\\b`,
      'i',
    );
    if (exact.test(both)) return 'an estimate presented as an exact number';
  }
  const allowed = new Set(JSON.stringify(facts).match(/\d+/g) ?? []);
  allowed.add('2027');
  const invented = (both.match(/\d+/g) ?? []).find((n) => !allowed.has(n));
  if (invented) return `a number (${invented}) that is not in the facts`;
  const named = otherNames.find((name) => name.length >= 3 && containsName(both, name));
  if (named) return 'another company’s name';
  return null;
}

/** Safe, fact-only lines for when the LLM is unavailable or its output was rejected twice. */
export function fallbackRoast(input: RoastInput): RoastData {
  const { profile, shipped, words, year } = input;
  const name = profile.name;
  let roast: string;
  if (shipped.status === 'ok' && shipped.data.total >= 3) {
    const about = shipped.data.estimated ? 'about ' : '';
    roast = `${name} shipped ${about}${shipped.data.total} things in ${year} and still found time to tweak the homepage.`;
  } else if (words.status === 'ok' && words.data.topWords[0]) {
    roast = `${name}’s website said “${words.data.topWords[0].term}” ${words.data.topWords[0].count} times in ${year}. We get it.`;
  } else {
    roast = `${name} spent ${year} building quietly. The website is still catching up.`;
  }
  return {
    roast,
    prediction: `In ${year + 1}, ${name} ships so fast the changelog needs its own changelog.`,
    origin: 'fallback',
  };
}

/** Names the roast must not mention: competitors from the AI card (they could include Olostep's own). */
export function otherCompanyNames(ai: Card<AiVisibilityData>): string[] {
  return ai.status === 'ok' ? ai.data.answers.flatMap((answer) => answer.brands) : [];
}

/** Three rounds of candidates before the fact-only fallback (2 left 3 of 40 launch wraps on it). */
const MAX_ATTEMPTS = 3;
/** Passing candidates sent to moderation per attempt. */
const MAX_REVIEWS = 2;

/**
 * Writes the roast: generate candidates, check them deterministically, moderate the first one
 * that passes with a second LLM call (then the next one), regenerate once with the reason,
 * and fall back to a safe fact-only line. Never fails.
 */
export async function writeRoast(
  ctx: StepContext,
  input: RoastInput,
): Promise<Result<RoastData, StepFailure>> {
  const facts = buildRoastFacts(input);
  const others = otherCompanyNames(input.ai);
  let avoid: string | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const draft = await ctx.deps.llm.generate({
      task: 'roast',
      system: ROAST_SYSTEM,
      prompt: roastPrompt(facts, avoid),
      schema: roastSchema,
      maxTokens: 2_000,
      signal: ctx.signal,
    });
    if (!draft.ok) {
      ctx.logger.warn('roast llm failed', { kind: draft.error.kind, attempt });
      break;
    }
    ctx.ledger.addLlm('roast', draft.value);

    const candidates = draft.value.data.candidates.map((c) => ({
      roast: c.roast.trim(),
      prediction: c.prediction.trim(),
    }));
    const problems = candidates.map((c) => checkRoast(c, facts, others));
    ctx.logger.debug('roast problems', { problems: problems.map(String).join(' | ') });
    const passing = candidates.filter((_, i) => problems[i] === null);
    ctx.logger.info('roast candidates checked', {
      attempt,
      total: candidates.length,
      passing: passing.length,
    });
    if (passing.length === 0) {
      avoid = `every candidate broke a rule (${problems.find(Boolean) ?? 'no candidates'})`;
      continue;
    }

    for (const candidate of passing.slice(0, MAX_REVIEWS)) {
      const review = await ctx.deps.llm.generate({
        task: 'moderation',
        system: MODERATION_SYSTEM,
        prompt: moderationPrompt({ startup: input.profile.name, ...candidate }),
        schema: moderationSchema,
        maxTokens: 200,
        signal: ctx.signal,
      });
      if (!review.ok) {
        // Fail closed: an unreviewed roast is never shown.
        ctx.logger.warn('moderation failed', { kind: review.error.kind, attempt });
        return ok(fallbackRoast(input));
      }
      ctx.ledger.addLlm('moderation', review.value);
      if (review.value.data.safe) return ok({ ...candidate, origin: 'llm' });
      ctx.logger.info('roast rejected by moderation', { attempt, reason: review.value.data.reason });
      ctx.logger.debug('rejected roast', { roast: candidate.roast });
      avoid = `a reviewer said: ${review.value.data.reason.slice(0, 120)}`;
    }
  }

  return ok(fallbackRoast(input));
}
