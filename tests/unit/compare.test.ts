import { describe, expect, test } from 'vitest';
import {
  bragRank,
  compareShipped,
  comparison,
  comparisonText,
  recordShipped,
  topShippers,
} from '../../lib/compare';
import type { Wrapped } from '../../lib/pipeline/types';
import { MemoryStore } from '../../lib/store/memory';
import type { Store } from '../../lib/store/types';

function wrapped(domain: string, total: number | null, year = 2026): Wrapped {
  return {
    year,
    profile: { name: domain.split('.')[0]?.toUpperCase() },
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

describe('top shippers board', () => {
  const put = async (store: MemoryStore, domain: string, total: number, slug: string, link = true) => {
    const w = wrapped(domain, total);
    await store.putRecord(
      {
        slug,
        domain,
        url: `https://${domain}`,
        status: 'complete',
        createdAt: '',
        updatedAt: '',
        steps: {},
        input: {},
        wrapped: w,
      },
      3600,
    );
    await recordShipped(store, w, link ? slug : undefined);
  };

  test('highest first, linked to each Wrapped, hidden domains left off', async () => {
    const store = new MemoryStore();
    await put(store, 'a.dev', 10, 'a-dev-1');
    await put(store, 'b.dev', 90, 'b-dev-1');
    await put(store, 'c.dev', 50, 'c-dev-1');
    await put(store, 'zero.dev', 0, 'zero-dev-1');
    const rows = await topShippers(store, 2026, 2, new Set(['b.dev']));
    expect(rows).toEqual([
      { domain: 'c.dev', name: 'C', slug: 'c-dev-1', total: 50, approximate: false },
      { domain: 'a.dev', name: 'A', slug: 'a-dev-1', total: 10, approximate: false },
    ]);
    expect(await topShippers(store, 2026, 0, new Set())).toEqual([]);
  });

  test('older entries fall back to the latest pointer; ones with no Wrapped left are skipped', async () => {
    const store = new MemoryStore();
    await put(store, 'old.dev', 30, 'old-dev-1', false);
    await store.setLatestSlug('old.dev', 'old-dev-1', 3600);
    await recordShipped(store, wrapped('gone.dev', 99));
    const rows = await topShippers(store, 2026, 5, new Set());
    expect(rows.map((r) => r.slug)).toEqual(['old-dev-1']);
  });

  test('a store error means no board, not a broken page', async () => {
    const store = {
      topScores: async () => {
        throw new Error('redis down');
      },
    } as unknown as Store;
    expect(await topShippers(store, 2026, 5, new Set())).toEqual([]);
  });

  test('only a rank that flatters is worth posting', () => {
    expect(bragRank({ percent: 50, others: 30 }, 50)).toEqual({ percent: 50, others: 30 });
    expect(bragRank({ percent: 49, others: 30 }, 50)).toBeNull();
  });
});
