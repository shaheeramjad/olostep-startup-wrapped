import type { AiEngine } from '../config/limits';

export interface EngineConfig {
  label: string;
  parser: string;
  /**
   * How the parser is called. `scrape`: one POST /v1/scrapes per question. `batch`: one POST
   * /v1/batches for all questions, because Olostep enables that parser on batches only.
   */
  via: 'scrape' | 'batch';
  url: (question: string) => string;
}

/**
 * The AI engines we ask, with Olostep's parser for each (docs.olostep.com/examples/geo).
 * Gemini's parser answers on /v1/batches only (Olostep, 2026-12-05; see ADR 0007).
 */
export const ENGINES: Record<AiEngine, EngineConfig> = {
  chatgpt: {
    label: 'ChatGPT',
    parser: '@olostep/chatgpt-results',
    via: 'scrape',
    url: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}`,
  },
  perplexity: {
    label: 'Perplexity',
    parser: '@olostep/perplexity-results',
    via: 'scrape',
    url: (q) => `https://www.perplexity.ai/?q=${encodeURIComponent(q)}`,
  },
  gemini: {
    label: 'Gemini',
    parser: '@olostep/gemini-results',
    via: 'batch',
    url: (q) => `https://gemini.google.com/?q=${encodeURIComponent(q)}`,
  },
};
