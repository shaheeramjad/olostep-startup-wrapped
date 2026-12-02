/**
 * Make a Wrapped from the command line. Spends real Olostep credits.
 *
 *   npm run wrapped -- https://example.com [--name "Example"] [--handle @example] [--record]
 *
 * Writes the Wrapped JSON to runs/<domain>-<time>.json and prints a summary with credits.
 * --record also saves every Olostep exchange (no API key) to tests/fixtures/recorded/<domain>/.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadEnv } from '../lib/config/env';
import { loadLimits } from '../lib/config/limits';
import { createClaudeProvider } from '../lib/llm/claude';
import { createLogger } from '../lib/log/logger';
import { createOlostepClient } from '../lib/olostep/client';
import { runWrapped } from '../lib/pipeline/run';
import { parseBlocklist } from '../lib/validation/blocklist';
import { validateStartupUrl } from '../lib/validation/url';
import { recordingFetch, recordingLlm, type RecordedExchange, type RecordedLlmCall } from './recorder';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' },
    handle: { type: 'string' },
    record: { type: 'boolean', default: false },
    out: { type: 'string', default: 'runs' },
  },
});

const rawUrl = positionals[0];
if (!rawUrl) {
  console.error('Usage: npm run wrapped -- <url> [--name "Name"] [--handle @handle] [--record]');
  process.exit(2);
}

const env = loadEnv();
const limits = loadLimits();
const logger = createLogger(
  { app: 'startup-wrapped-cli' },
  { level: env.LOG_LEVEL, write: (line) => process.stderr.write(`${line}\n`) },
);

const site = await validateStartupUrl(rawUrl, { blocklist: parseBlocklist(env.BLOCKED_DOMAINS) });
if (!site.ok) {
  console.error(`Invalid URL: ${site.error.message}`);
  process.exit(2);
}

const exchanges: RecordedExchange[] = [];
const baseFetch = (url: string, init: RequestInit) => fetch(url, init);
const olostep = createOlostepClient({
  apiKey: env.OLOSTEP_API_KEY,
  baseUrl: env.OLOSTEP_API_BASE_URL || undefined,
  fetch: values.record ? recordingFetch(baseFetch, exchanges) : baseFetch,
  logger,
});
const llmCalls: RecordedLlmCall[] = [];
const claude = createClaudeProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.LLM_MODEL });
const llm = values.record ? recordingLlm(claude, llmCalls) : claude;

const started = Date.now();
const result = await runWrapped(
  { site: site.value, name: values.name, handle: values.handle },
  { olostep, llm, logger, now: () => new Date() },
  limits,
  (event) =>
    process.stderr.write(
      `  ${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s  ${event.step.padEnd(13)} ${event.state}\n`,
    ),
);

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
await mkdir(values.out, { recursive: true });
const outFile = join(values.out, `${site.value.domain}-${stamp}.json`);
await writeFile(outFile, `${JSON.stringify(result.ok ? result.value : result.error, null, 2)}\n`);

if (values.record) {
  const dir = join('tests', 'fixtures', 'recorded', site.value.domain);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'olostep.json'), `${JSON.stringify(exchanges, null, 2)}\n`);
  await writeFile(join(dir, 'llm.json'), `${JSON.stringify(llmCalls, null, 2)}\n`);
  await writeFile(
    join(dir, 'meta.json'),
    `${JSON.stringify({ url: site.value.url, recordedAt: new Date().toISOString(), limits }, null, 2)}\n`,
  );
  console.error(`Recorded ${exchanges.length} Olostep exchanges and ${llmCalls.length} LLM calls in ${dir}`);
}

if (!result.ok) {
  console.error(
    `\nNo Wrapped: ${result.error.message} (${result.error.kind}). Credits spent: ${result.error.usage.creditsTotal}.`,
  );
  console.error(`Details: ${outFile}`);
  process.exit(1);
}

const w = result.value;
const line = (label: string, value: string) => console.log(`${label.padEnd(22)}${value}`);
console.log(`\n${w.profile.name} (${w.site.domain}): ${w.status}, ${(w.durationMs / 1000).toFixed(1)}s`);
line('Hook', `${w.hook.approximate ? 'about ' : ''}${w.hook.value} ${w.hook.label}`);
for (const [name, card] of Object.entries(w.cards))
  line(`  ${name}`, card.status === 'ok' ? 'ok' : `unavailable: ${card.note}`);
line('Credits', `${w.usage.creditsTotal}${w.usage.creditsEstimated ? ' (some estimated)' : ''}`);
const byStep = new Map<string, number>();
for (const c of w.usage.credits) byStep.set(c.step, (byStep.get(c.step) ?? 0) + c.credits);
for (const [stepName, credits] of byStep) line(`  ${stepName}`, String(credits));
line('LLM', `$${w.usage.llmCostUsd.toFixed(4)} (${w.usage.llm.length} calls)`);
console.log(`\nJSON: ${outFile}`);
