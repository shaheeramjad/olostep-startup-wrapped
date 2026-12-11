/**
 * Rebuild a Wrapped from a recording, with the current code and no network or credits.
 *
 *   npm run wrapped:replay -- resend.com [--live-roast]
 *
 * Uses tests/fixtures/recorded/<domain>/ (made with `npm run wrapped -- <url> --record`). Handy for
 * changing card logic without spending credits: the Olostep responses and LLM outputs are real.
 * Credits in the output are the ones those recorded responses reported.
 * --live-roast writes the roast again with the real LLM (ANTHROPIC_API_KEY), from the current facts;
 * every other step still replays. No Olostep credits are spent.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv } from '../lib/config/env';
import { limitsSchema } from '../lib/config/limits';
import { createClaudeProvider } from '../lib/llm/claude';
import type { LlmProvider } from '../lib/llm/types';
import { createLogger, silentLogger } from '../lib/log/logger';
import { createOlostepClient } from '../lib/olostep/client';
import { runWrapped } from '../lib/pipeline/run';
import { parseStartupUrl } from '../lib/validation/url';
import { loadRecording, replayFetch, replayLlm } from '../lib/dev/replay';

const domain = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const liveRoast = process.argv.includes('--live-roast');
/** --verbose prints the pipeline's log (debug level) to stderr, e.g. why roast candidates were rejected. */
const verbose = process.argv.includes('--verbose');
if (!domain) {
  console.error('Usage: npm run wrapped:replay -- <recorded domain>');
  process.exit(2);
}

/** Recorded outputs for every task except the roast and its moderation, which use the real LLM. */
function withLiveRoast(recorded: LlmProvider): LlmProvider {
  const env = loadEnv();
  const live = createClaudeProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.LLM_MODEL });
  return {
    name: 'replay+live-roast',
    model: live.model,
    generate: (request) =>
      ['roast', 'moderation'].includes(request.task) ? live.generate(request) : recorded.generate(request),
  };
}

const recording = loadRecording(domain);
const replay = replayFetch(recording.exchanges);
const site = parseStartupUrl(recording.meta.url, []);
if (!site.ok) throw new Error(`Recording has an invalid URL: ${recording.meta.url}`);
const recordedAt = new Date(recording.meta.recordedAt);

const result = await runWrapped(
  { site: site.value, id: `replay-${domain}` },
  {
    olostep: createOlostepClient({ apiKey: 'replay', fetch: replay.fetch, sleep: async () => undefined }),
    llm: liveRoast ? withLiveRoast(replayLlm(recording.llm)) : replayLlm(recording.llm),
    logger: verbose ? createLogger({ app: 'replay' }, { level: 'debug' }) : silentLogger,
    now: () => recordedAt,
  },
  limitsSchema.parse(recording.meta.limits),
);

if (replay.misses.length > 0)
  console.error(`Not in the recording (answered 404): ${replay.misses.join(', ')}`);
await mkdir('runs', { recursive: true });
const out = join('runs', `${domain}-replay.json`);
await writeFile(out, `${JSON.stringify(result.ok ? result.value : result.error, null, 2)}\n`);
console.log(result.ok ? `${result.value.status}: ${out}` : `failed (${result.error.kind}): ${out}`);
