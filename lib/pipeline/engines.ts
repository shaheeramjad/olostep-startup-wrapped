import type { AiEngine } from '../config/limits';

/**
 * The AI engines we ask, with Olostep's parser for each (docs.olostep.com/examples/geo).
 * Called through POST /v1/scrapes with `parser`, not batches: see PLAN.md section 3.
 */
export const ENGINES: Record<AiEngine, { label: string; parser: string; url: (question: string) => string }> =
  {
    chatgpt: {
      label: 'ChatGPT',
      parser: '@olostep/chatgpt-results',
      url: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}`,
    },
    perplexity: {
      label: 'Perplexity',
      parser: '@olostep/perplexity-results',
      url: (q) => `https://www.perplexity.ai/?q=${encodeURIComponent(q)}`,
    },
    gemini: {
      label: 'Gemini',
      parser: '@olostep/gemini-results',
      url: (q) => `https://gemini.google.com/?q=${encodeURIComponent(q)}`,
    },
  };
