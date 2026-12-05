import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { err, ok } from '../result';
import type { LlmError, LlmProvider, LlmRequest } from './types';

export const DEFAULT_CLAUDE_MODEL = 'claude-haiku-5-5';
export const MISSING_ANTHROPIC_KEY_MESSAGE = 'Anthropic API key is missing. Set ANTHROPIC_API_KEY.';

export interface ClaudeProviderOptions {
  apiKey?: string;
  model?: string;
  /** Per-call timeout in ms. */
  timeoutMs?: number;
  /** Injected in tests. */
  client?: Pick<Anthropic, 'messages'>;
}

/** Maps SDK exceptions to our error kinds; most specific classes first. */
function toLlmError(error: unknown): LlmError {
  if (error instanceof Anthropic.RateLimitError)
    return { kind: 'rate_limit', message: 'The LLM rate limit was reached.' };
  if (error instanceof Anthropic.APIConnectionError)
    return { kind: 'network', message: 'Could not reach the LLM API.' };
  if (error instanceof Anthropic.APIError)
    return { kind: 'api', message: `LLM API error (HTTP ${error.status ?? '?'}).` };
  return { kind: 'api', message: error instanceof Error ? error.message : String(error) };
}

/**
 * Claude through the official SDK, with structured output validated by zod.
 * Effort is `low`: these are short extraction and writing tasks where depth adds cost, not quality.
 */
export function createClaudeProvider(options: ClaudeProviderOptions = {}): LlmProvider {
  const model = options.model ?? DEFAULT_CLAUDE_MODEL;
  const thinkingOff = model.startsWith('claude-haiku');
  let client = options.client;

  return {
    name: 'anthropic',
    model,
    async generate<T>(request: LlmRequest<T>) {
      if (!client) {
        const apiKey = options.apiKey?.trim();
        if (!apiKey) return err({ kind: 'config', message: MISSING_ANTHROPIC_KEY_MESSAGE });
        client = new Anthropic({ apiKey, maxRetries: 2, timeout: options.timeoutMs ?? 60_000 });
      }
      try {
        const response = await client.messages.parse(
          {
            model,
            max_tokens: request.maxTokens,
            system: request.system,
            messages: [{ role: 'user', content: request.prompt }],
            // Short extraction and writing tasks: thinking adds latency and eats max_tokens without
            // improving them. Haiku accepts `disabled` at effort `high` or below; some larger models
            // reject it (400), so it is only sent to Haiku.
            ...(thinkingOff ? { thinking: { type: 'disabled' as const } } : {}),
            output_config: { effort: 'low', format: zodOutputFormat(request.schema) },
          },
          { signal: request.signal },
        );
        if (response.stop_reason === 'refusal')
          return err({ kind: 'refusal', message: 'The model declined this request.' });
        if (response.stop_reason === 'max_tokens')
          return err({ kind: 'truncated', message: 'The model ran out of tokens.' });
        const checked = request.schema.safeParse(response.parsed_output);
        if (!checked.success)
          return err({ kind: 'invalid_output', message: 'The model returned output in the wrong shape.' });
        return ok({
          data: checked.data,
          model,
          usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
        });
      } catch (error) {
        return err(toLlmError(error));
      }
    },
  };
}
