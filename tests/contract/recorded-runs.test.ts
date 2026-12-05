/**
 * Contract tests: the full pipeline against real Olostep responses and real LLM outputs recorded
 * by `npm run wrapped -- <url> --record`. No network, no credits. If Olostep changes a response
 * shape we depend on, these fail at the schema boundary.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { limitsSchema } from '../../lib/config/limits';
import { silentLogger } from '../../lib/log/logger';
import { createOlostepClient } from '../../lib/olostep/client';
import { runWrapped } from '../../lib/pipeline/run';
import { parseStartupUrl } from '../../lib/validation/url';
import { RECORDED_DIR, loadRecording, replayFetch, replayLlm } from '../../lib/dev/replay';

const domains = existsSync(RECORDED_DIR)
  ? readdirSync(RECORDED_DIR).filter((d) => existsSync(join(RECORDED_DIR, d, 'llm.json')))
  : [];

describe.each(domains)('recorded run: %s', (domain) => {
  test('produces a Wrapped from the recorded responses alone', async () => {
    const recording = loadRecording(domain);
    const replay = replayFetch(recording.exchanges);
    const olostep = createOlostepClient({
      apiKey: 'test-key',
      fetch: replay.fetch,
      sleep: async () => undefined,
    });
    const site = parseStartupUrl(recording.meta.url, []);
    if (!site.ok) throw new Error('bad fixture url');
    const now = new Date(recording.meta.recordedAt);

    const result = await runWrapped(
      { site: site.value, id: `contract-${domain}` },
      { olostep, llm: replayLlm(recording.llm), logger: silentLogger, now: () => now },
      limitsSchema.parse(recording.meta.limits),
    );

    // These recordings predate Gemini moving to /v1/batches (2026-12-05): they hold its scrape 403s,
    // not a batch. The batch call is answered 404, so Gemini fails here just as it did when recorded.
    expect(replay.misses.filter((miss) => !miss.startsWith('POST /batches '))).toEqual([]);
    if (!result.ok) throw new Error(`run failed: ${result.error.kind}`);
    const wrapped = result.value;

    // Every card the recording had data for is present.
    for (const card of ['shipped', 'words', 'mentions', 'roast'] as const) {
      expect(wrapped.cards[card].status, card).toBe('ok');
    }
    // Credits are summed from the responses, and never zero for a real run.
    expect(wrapped.usage.creditsTotal).toBeGreaterThan(0);
    // Facts keep their sources.
    expect(wrapped.sources.length).toBeGreaterThan(0);

    expect({
      hook: wrapped.hook,
      shipped:
        wrapped.cards.shipped.status === 'ok'
          ? { ...wrapped.cards.shipped.data, urlsScanned: undefined }
          : null,
      topWords:
        wrapped.cards.words.status === 'ok'
          ? wrapped.cards.words.data.topWords.slice(0, 5).map((w) => w.term)
          : null,
      ai:
        wrapped.cards.ai.status === 'ok'
          ? {
              answered: wrapped.cards.ai.data.answered,
              mentioned: wrapped.cards.ai.data.mentioned,
              failed: wrapped.cards.ai.data.enginesFailed,
            }
          : null,
      mentions:
        wrapped.cards.mentions.status === 'ok'
          ? wrapped.cards.mentions.data.items.map((m) => m.domain)
          : null,
      credits: wrapped.usage.creditsTotal,
    }).toMatchSnapshot();
  });
});
