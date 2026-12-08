import { describe, expect, test } from 'vitest';
import { compareShipped, comparison, comparisonText, recordShipped } from '../../lib/compare';
import type { Wrapped } from '../../lib/pipeline/types';
import { MemoryStore } from '../../lib/store/memory';
import type { Store } from '../../lib/store/types';

function wrapped(domain: string, total: number | null, year = 2026): Wrapped {
  return {
    year,
    site: { url: `https://${domain}`, hostname: domain, domain },
    cards: {
      shipped:
        total === null
          ? { status: 'unavailable', note: 'No dates' }
          : {
              status: 'ok',
              data: {
                year,
                total,
                estimated: false,
                byKind: { changelog: total, blog: 0, docs: 0, product: 0 },
                listingEntries: 0,
                highlights: [],
                urlsScanned: 10,
                sitemapDatesUsed: false,
              },
            },
    },
  } as unknown as Wrapped;
}

describe('comparison', () => {
  test('rounds down so "more than" stays true, and never says 100%', () => {
    expect(comparison(82, 101, 25)).toEqual({ percent: 82, others: 100 });
    expect(comparison(2, 4, 1)).toEqual({ percent: 66, others: 3 });
    expect(comparison(30, 31, 25)).toEqual({ percent: 99, others: 30 });
  });

  test('stays quiet with too few startups or nobody below', () => {
    expect(comparison(10, 20, 25)).toBeNull();
    expect(comparison(0, 100, 25)).toBeNull();
  });

  test('reads as a sentence', () => {
    expect(comparisonText({ percent: 82, others: 1400 }, 2026)).toBe(
      'More than 82% of the 1,400 startups we’ve wrapped for 2026',
    );
  });
});

describe('the shipped board', () => {
  test('ranks a startup against the others of the same year, one entry per domain', async () => {
    const store = new MemoryStore();
    for (const [i, total] of [5, 10, 20, 40].entries())
      await recordShipped(store, wrapped(`s${i}.dev`, total));
    await recordShipped(store, wrapped('old.dev', 1, 2025));
    await recordShipped(store, wrapped('none.dev', null));
    const me = wrapped('me.dev', 30);
    await recordShipped(store, me);
    await recordShipped(store, me);
    expect(await compareShipped(store, me, 4)).toEqual({ percent: 75, others: 4 });
    expect(await compareShipped(store, me, 5)).toBeNull();
    expect(await compareShipped(store, wrapped('none.dev', null), 1)).toBeNull();
  });

  test('a store error means no comparison, not a broken page', async () => {
    const warnings: string[] = [];
    const store = {
      rankScore: async () => {
        throw new Error('redis down');
      },
    } as unknown as Store;
    const logger = { warn: (msg: string) => warnings.push(msg) } as never;
    expect(await compareShipped(store, wrapped('me.dev', 30), 1, logger)).toBeNull();
    expect(warnings).toEqual(['comparison unavailable']);
  });
});
