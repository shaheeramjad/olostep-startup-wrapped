import type { AiEngine } from '../config/limits';
import { ENGINES } from '../pipeline/engines';
import type { StepName, StepState } from '../pipeline/types';

/**
 * What the progress screen says for each step, and the Olostep endpoint behind it (shown as a
 * chip, so developers see exactly which API does what). Order follows the pipeline.
 */
export interface StepCopy {
  step: StepName;
  label: string;
  endpoint: string | null;
}

/** "ChatGPT", "ChatGPT and Gemini", "ChatGPT, Perplexity and Gemini". */
export function listEngines(engines: readonly AiEngine[]): string {
  const names = engines.map((engine) => ENGINES[engine].label);
  if (names.length <= 1) return names[0] ?? 'AI assistants';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export function progressSteps(engines: readonly AiEngine[]): StepCopy[] {
  return [
    { step: 'homepage', label: 'Reading your homepage', endpoint: '/v1/scrapes' },
    { step: 'profile', label: 'Working out what you do', endpoint: null },
    { step: 'discover', label: 'Mapping your site', endpoint: '/v1/maps' },
    { step: 'crawl', label: 'Reading your pages', endpoint: '/v1/crawls' },
    {
      step: 'aiVisibility',
      label: `Asking ${listEngines(engines)} about you`,
      endpoint: '/v1/scrapes + parser',
    },
    { step: 'mentions', label: 'Searching the web for you', endpoint: '/v1/searches' },
    { step: 'shipped', label: 'Counting what you shipped', endpoint: null },
    { step: 'themes', label: 'Counting your words', endpoint: null },
    { step: 'roast', label: 'Writing your roast', endpoint: null },
  ];
}

/** Steps that finished, for the screen-reader announcement and the counter. */
export function finishedCount(steps: Partial<Record<StepName, StepState>>): number {
  return Object.values(steps).filter((state) => state !== 'running').length;
}
