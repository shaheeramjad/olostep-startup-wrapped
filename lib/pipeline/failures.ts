import { OlostepError } from '../olostep/errors';
import type { StepFailure, StepName } from './types';

/** Errors that make the rest of the run pointless: every later call would fail the same way. */
export function isFatalOlostepError(error: unknown): error is OlostepError {
  return error instanceof OlostepError && (error.kind === 'auth' || error.kind === 'credits');
}

/** Friendly card notes per step. Plain, specific, never blaming the founder. */
export const STEP_NOTES: Record<StepName, string> = {
  homepage: 'We couldn’t load your homepage this time.',
  profile: 'We couldn’t work out what your product does from the homepage.',
  discover: 'We couldn’t list your site’s pages this time.',
  crawl: 'We couldn’t read enough of your site this time.',
  shipped: 'We couldn’t find dated pages on your site, so we didn’t guess.',
  themes: 'We didn’t find enough text on your site to count words.',
  aiVisibility: 'The AI assistants didn’t answer in time.',
  mentions: 'Web search didn’t come back this time.',
  roast: 'Our comedian is shy today.',
};

/** Turns anything a step threw into a StepFailure. `signal` tells a deadline apart from an error. */
export function toStepFailure(step: StepName, error: unknown, signal: AbortSignal): StepFailure {
  if (signal.aborted) {
    return { step, state: 'timed_out', detail: 'deadline reached', note: STEP_NOTES[step] };
  }
  const detail =
    error instanceof OlostepError
      ? `${error.kind}${error.status ? ` ${error.status}` : ''}: ${error.message}`
      : error instanceof Error
        ? error.message
        : String(error);
  return { step, state: 'failed', detail, note: STEP_NOTES[step] };
}

export function stepFailure(step: StepName, detail: string, note = STEP_NOTES[step]): StepFailure {
  return { step, state: 'failed', detail, note };
}
