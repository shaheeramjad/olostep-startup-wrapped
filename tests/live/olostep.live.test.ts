/**
 * Live Olostep API checks. They spend real credits (about 1 per run), so they run only in the
 * `Live API` workflow behind an approval step, or locally with `npm run test:live`.
 */
import { describe, expect, test } from 'vitest';
import { createOlostepClient } from '../../lib/olostep/client';
import { OlostepAuthError } from '../../lib/olostep/errors';

const key = process.env.OLOSTEP_API_KEY;

describe.skipIf(!key)('Olostep API (live)', () => {
  test('a scrape returns the fields we read, with credits', async () => {
    const response = await createOlostepClient({ apiKey: key }).scrapes.create({
      url: 'https://example.com',
      formats: ['markdown'],
    });
    expect(response.id).toBeTruthy();
    // Assert the contract, not the page's exact copy (example.com rewords it from time to time).
    expect(response.result.markdown_content ?? '').toMatch(/domain/i);
    expect(response.credits_consumed).toBeGreaterThan(0);
  });

  test('a bad key is rejected with the house message (costs nothing)', async () => {
    const error = await createOlostepClient({ apiKey: 'invalid-key-for-test' })
      .scrapes.create({ url: 'https://example.com', formats: ['markdown'] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OlostepAuthError);
    expect((error as Error).message).toBe('Olostep rejected the API key (HTTP 401). Check OLOSTEP_API_KEY.');
  });
});
