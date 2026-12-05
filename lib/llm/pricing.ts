import type { LlmUsage } from './types';

/**
 * USD per million tokens (Anthropic first-party API, prompts under 100k tokens), used only to
 * log an estimated cost per Wrapped. Source: Anthropic pricing, checked 2026-12-01.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
};

/** Estimated USD cost, or null for a model we have no price for. */
export function estimateLlmCostUsd(model: string, usage: LlmUsage): number | null {
  const price = PRICES[model];
  if (!price) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
