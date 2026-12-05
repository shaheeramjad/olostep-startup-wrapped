/** Shapes of recorded runs (tests/fixtures/recorded/<domain>/). */

export interface RecordedExchange {
  method: string;
  path: string;
  query: Record<string, string>;
  requestBody: unknown;
  status: number;
  responseBody: unknown;
}

export interface RecordedLlmCall {
  task: string;
  ok: boolean;
  /** The structured output (or the error), never the prompt: prompts carry whole pages. */
  output: unknown;
  usage?: { inputTokens: number; outputTokens: number };
}
