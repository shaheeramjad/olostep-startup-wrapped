import { PROFILE_SYSTEM, profilePrompt, profileSchema } from '../../llm/prompts/profile';
import { err, ok, type Result } from '../../result';
import type { StepContext } from '../context';
import { mentionsStartup, startupAliases } from '../parse/names';
import type { StartupProfile } from '../types';
import type { Homepage } from './homepage';

/** The LLM saw a parked page, an error page or a login wall. We stop before spending more credits. */
export interface NotAStartupSite {
  kind: 'not_startup';
}

const titleCase = (label: string) =>
  label
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

/** Keeps questions that are real, short and brand-free (the model must not leak the name into them). */
export function cleanQuestions(
  questions: readonly string[],
  aliases: readonly string[],
  max: number,
): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of questions) {
    const question = raw.replace(/\s+/g, ' ').trim();
    const key = question.toLowerCase();
    if (question.length < 10 || question.length > 160 || seen.has(key) || mentionsStartup(question, aliases))
      continue;
    seen.add(key);
    kept.push(question);
  }
  return kept.slice(0, max);
}

/**
 * Describes the startup from its homepage with the LLM. If the LLM fails we fall back to the
 * domain name, with no category and no questions (the AI card is then skipped, not invented).
 */
export async function buildProfile(
  ctx: StepContext,
  homepage: Homepage,
  givenName: string | undefined,
): Promise<Result<StartupProfile, NotAStartupSite>> {
  const fallbackName = givenName?.trim() || titleCase(ctx.site.label);
  const response = await ctx.deps.llm.generate({
    task: 'profile',
    system: PROFILE_SYSTEM,
    prompt: profilePrompt({
      domain: ctx.site.domain,
      givenName,
      title: homepage.title ?? undefined,
      markdown: homepage.markdown.slice(0, 8_000),
    }),
    schema: profileSchema,
    maxTokens: 2_000,
    signal: ctx.signal,
  });

  if (!response.ok) {
    ctx.logger.warn('profile llm failed, using fallback', { kind: response.error.kind });
    return ok({
      name: fallbackName,
      category: null,
      audience: null,
      oneLiner: null,
      questions: [],
      origin: 'fallback',
    });
  }
  ctx.ledger.addLlm('profile', response.value);
  const output = response.value.data;
  if (!output.isStartupSite) return err({ kind: 'not_startup' });

  const name = givenName?.trim() || output.name.trim().slice(0, 60) || fallbackName;
  const clip = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max) || null;
  return ok({
    name,
    category: clip(output.category.toLowerCase(), 60),
    audience: clip(output.audience, 40),
    oneLiner: clip(output.oneLiner, 160),
    questions: cleanQuestions(
      output.questions,
      startupAliases(name, ctx.site.domain),
      ctx.limits.aiQuestionsPerEngine,
    ),
    origin: 'llm',
  });
}
