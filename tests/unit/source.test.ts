import { describe, expect, test } from 'vitest';
import { startupsWrapped } from '../../lib/compare';
import { MemoryStore } from '../../lib/store/memory';
import { detectSource, parseSource, sourceFromRef, withRef } from '../../lib/usage/source';

const SITE = 'https://olostep-startup-wrapped.vercel.app';

describe('where a visit came from', () => {
  test('?ref= wins, with aliases; unknown names are other', () => {
    expect(detectSource(`${SITE}/?ref=whatsapp`, 'https://t.co/abc')).toEqual({
      source: 'whatsapp',
      entry: 'home',
    });
    expect(detectSource(`${SITE}/?utm_source=Twitter`, '')).toEqual({ source: 'x', entry: 'home' });
    expect(sourceFromRef('LI')).toBe('linkedin');
    expect(sourceFromRef('my-launch-post')).toBe('other');
  });

  test('otherwise the referring site; our own pages and no referrer are direct', () => {
    expect(detectSource(`${SITE}/w/acme-dev-abc234`, 'https://t.co/xyz').source).toBe('x');
    expect(detectSource(`${SITE}/`, 'https://www.linkedin.com/feed/').source).toBe('linkedin');
    expect(detectSource(`${SITE}/`, 'https://lnkd.in/abc').source).toBe('linkedin');
    expect(detectSource(`${SITE}/`, 'https://news.ycombinator.com/').source).toBe('other');
    expect(detectSource(`${SITE}/`, `${SITE}/w/x-dev-abc234`).source).toBe('direct');
    expect(detectSource(`${SITE}/`, 'not a url').source).toBe('direct');
    expect(detectSource(`${SITE}/`, '').source).toBe('direct');
  });

  test('a first page under /w/ means the visitor arrived on a shared Wrapped', () => {
    expect(detectSource(`${SITE}/w/acme-dev-abc234?ref=x`, '')).toEqual({ source: 'x', entry: 'receipt' });
  });

  test('the server accepts only known values, and never fails on bad ones', () => {
    expect(parseSource({ source: 'x', entry: 'receipt' })).toEqual({ source: 'x', entry: 'receipt' });
    expect(parseSource({ source: 'evil:key', entry: 1 })).toEqual({ source: 'direct', entry: 'home' });
    expect(parseSource(undefined)).toEqual({ source: 'direct', entry: 'home' });
  });

  test('withRef adds or replaces the ref', () => {
    expect(withRef(`${SITE}/w/a?ref=dm`, 'x')).toBe(`${SITE}/w/a?ref=x`);
  });
});

describe('startups wrapped count', () => {
  test('one per domain, hidden below the minimum, null on store errors', async () => {
    const store = new MemoryStore();
    for (const [i, domain] of ['a.dev', 'b.dev', 'c.dev', 'a.dev'].entries()) {
      await store.setScore('shipped:2026', domain, i, 3600);
    }
    expect(await startupsWrapped(store, 2026, 3)).toBe(3);
    expect(await startupsWrapped(store, 2026, 4)).toBeNull();
    expect(await startupsWrapped(store, 2025, 1)).toBeNull();
    const broken = { rankScore: () => Promise.reject(new Error('down')) } as unknown as MemoryStore;
    expect(await startupsWrapped(broken, 2026, 1)).toBeNull();
  });
});

describe('wrapped year', () => {
  test('January still wraps the year that just ended; February on is the current year', async () => {
    const { wrappedYear } = await import('../../lib/pipeline/year');
    expect(wrappedYear(new Date('2026-12-31T23:59:59Z'))).toBe(2026);
    expect(wrappedYear(new Date('2027-01-01T00:00:00Z'))).toBe(2026);
    expect(wrappedYear(new Date('2027-01-31T23:59:59Z'))).toBe(2026);
    expect(wrappedYear(new Date('2027-02-01T00:00:00Z'))).toBe(2027);
  });
});
