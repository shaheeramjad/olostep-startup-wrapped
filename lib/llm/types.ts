import type { z } from 'zod';
import type { Result } from '../result';

/**
 * Provider-agnostic LLM interface. Pipeline steps depend on this, never on a vendor SDK,
 * so the provider can be swapped (ADR 0006) and every step can be tested with a fake.
 */

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export type LlmErrorKind =
  'config' | 'refusal' | 'truncated' | 'invalid_output' | 'rate_limit' | 'api' | 'network';

export interface LlmError {
  kind: LlmErrorKind;
  message: string;
}

export interface LlmRequest<T> {
  /** Short task name for logs and cost accounting, e.g. `profile`. */
  task: string;
  system: string;
  prompt: string;
  /** The structured output we want back; the provider validates against it. */
  schema: z.ZodType<T>;
  maxTokens: number;
  signal?: AbortSignal;
}

export interface LlmResponse<T> {
  data: T;
  usage: LlmUsage;
  model: string;
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generate<T>(request: LlmRequest<T>): Promise<Result<LlmResponse<T>, LlmError>>;
}
