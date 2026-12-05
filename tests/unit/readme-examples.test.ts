/**
 * Every ```ts example in README.md runs here against a fake HTTP layer, so the docs cannot drift
 * from the code (house rule). Imports like './lib/...' are pointed at the repo; global fetch answers
 * like the Olostep API would.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const readme = readFileSync(join(root, 'README.md'), 'utf8');
const examples = [...readme.matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1] ?? '');
const dir = join(root, 'tests', '.readme-examples');

const chatgptAnswer = { answer_markdown: 'Try Acme or Postbox.', sources: [{ url: 'https://review.dev' }] };

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('README examples', () => {
  test('there are examples to check', () => expect(examples.length).toBeGreaterThanOrEqual(2));

  test.each(examples.map((code, i) => [i + 1, code] as const))('example %i runs', async (index, code) => {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `example-${index}.ts`);
    writeFileSync(file, code.replaceAll("from './lib/", `from '${root}/lib/`));

    const fetch = vi.fn(async (url: string | URL) => {
      if (String(url).endsWith('/v1/scrapes')) {
        return new Response(
          JSON.stringify({
            id: 'scrape_1',
            credits_consumed: 2,
            result: { json_content: JSON.stringify(chatgptAnswer) },
          }),
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetch);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await import(/* @vite-ignore */ file);
      expect(log).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('the outputs are what the README says', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            id: 's',
            credits_consumed: 2,
            result: { json_content: JSON.stringify(chatgptAnswer) },
          }),
        ),
    );
    mkdirSync(dir, { recursive: true });
    for (const [i, code] of examples.entries()) {
      const file = join(dir, `check-${i}.ts`);
      writeFileSync(file, code.replaceAll("from './lib/", `from '${root}/lib/`));
      await import(/* @vite-ignore */ file);
    }
    vi.unstubAllGlobals();
    expect(log.mock.calls).toEqual([['Try Acme or Postbox.', '(2 credits)'], ['acme.dev']]);
  });
});
