import type { Limits } from '../config/limits';
import type { LlmProvider, LlmResponse } from '../llm/types';
import { estimateLlmCostUsd } from '../llm/pricing';
import type { Logger } from '../log/logger';
import type { OlostepClient } from '../olostep/client';
import type { StartupSite } from '../validation/url';
import type { CreditEntry, LlmEntry, StepName } from './types';

/** Everything a step needs from the outside world, injected so steps run with fakes in tests. */
export interface Deps {
  olostep: OlostepClient;
  llm: LlmProvider;
  logger: Logger;
  now: () => Date;
}

/** Records credits and LLM tokens as each call returns. */
export class UsageLedger {
  readonly credits: CreditEntry[] = [];
  readonly llm: LlmEntry[] = [];

  /** Uses the credits the API reported; falls back to the documented price, marked as estimated. */
  addCredits(
    step: StepName,
    endpoint: string,
    reported: number | null | undefined,
    documented: number,
  ): void {
    const known = typeof reported === 'number' && Number.isFinite(reported);
    this.credits.push({ step, endpoint, credits: known ? reported : documented, estimated: !known });
  }

  addLlm(task: string, response: Pick<LlmResponse<unknown>, 'model' | 'usage'>): void {
    this.llm.push({
      task,
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
      costUsd: estimateLlmCostUsd(response.model, response.usage),
    });
  }

  get creditsTotal(): number {
    return this.credits.reduce((sum, entry) => sum + entry.credits, 0);
  }

  get creditsEstimated(): boolean {
    return this.credits.some((entry) => entry.estimated);
  }

  get llmCostUsd(): number {
    return this.llm.reduce((sum, entry) => sum + (entry.costUsd ?? 0), 0);
  }
}

export interface StepContext {
  deps: Deps;
  limits: Limits;
  site: StartupSite;
  year: number;
  /** Aborts when the Wrapped deadline passes or a fatal error stops the run. */
  signal: AbortSignal;
  ledger: UsageLedger;
  logger: Logger;
}

/** Documented credit prices (docs.olostep.com), used only when a response omits `credits_consumed`. */
export const DOCUMENTED_CREDITS = {
  scrape: 1,
  /** 1 credit, plus 1 per extra 1,000 URLs returned. */
  map: (urls: number) => 1 + Math.floor(Math.max(0, urls - 1) / 1000),
  crawlPage: 1,
  search: 15,
  parser: { chatgpt: 5, perplexity: 3, gemini: 3 },
} as const;
