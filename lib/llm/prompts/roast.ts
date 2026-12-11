import { z } from 'zod';

/** The roast line and 2027 prediction, written only from facts we collected. */

const candidateSchema = z.object({ roast: z.string(), prediction: z.string() });
/** Three candidates per call: the model misses a hard rule about half the time, so we pick the first that passes. */
export const roastSchema = z.object({ candidates: z.array(candidateSchema) });
export type RoastCandidate = z.infer<typeof candidateSchema>;
export const ROAST_CANDIDATES = 3;

export const ROAST_MAX_CHARS = 160;
export const PREDICTION_MAX_CHARS = 130;

export const ROAST_SYSTEM = `You write the last card of a startup's "Wrapped 2026": a short roast and a prediction for 2027. Write ${ROAST_CANDIDATES} different candidates, each with a roast and a prediction.

Tone: a friend teasing at a launch party. Witty, warm, specific. The founder should laugh and want to share it.

How to write a good one:
- Build each roast on one fact, or two that obviously belong together. It must make literal sense to someone who reads only the facts.
- Tease what the startup does a lot of (a word it repeats, how much it shipped, how often AI assistants name it). Never tease small numbers or what is missing (few posts, few AI mentions, a quiet changelog): that reads as mean.
- Skip words that are clearly website furniture (navigation, buttons, testimonials such as "customer since").
- Make the three candidates use different facts.

Hard rules:
- Use only the facts given. Do not invent numbers, features, customers or events. Every number you write must appear in the facts.
- When a fact says approximate: true, say "about" before that number.
- Joke about the product and the website only: their words, their changelog, their habits, what AI assistants say.
- Never mention people (founders, staff, customers), their looks, age or background.
- Never mention politics, religion, health, race, gender, sexuality, money trouble, layoffs, funding, lawsuits, death, violence, drugs or alcohol.
- No profanity, no insults, no sarcasm about the product being bad or failing.
- Never name any other company or product. Only the startup's own name.
- No hashtags, emojis, links or @handles.
- roast: one sentence, at most ${ROAST_MAX_CHARS} characters. Short is funnier: aim for about 110.
- prediction: one sentence starting with "In 2027,", at most ${PREDICTION_MAX_CHARS} characters, playful and kind.
- Speak to the startup by name, not "you".`;

export function roastPrompt(facts: Record<string, unknown>, avoid?: string): string {
  const lines = ['<facts>', JSON.stringify(facts, null, 2), '</facts>'];
  if (avoid) lines.push('', `Your previous attempt was rejected: ${avoid}. Write a different one.`);
  return lines.join('\n');
}
