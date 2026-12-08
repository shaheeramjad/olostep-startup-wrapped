import { describe, expect, test } from 'vitest';
import type { Wrapped } from '../../lib/pipeline/types';
import { score } from '../../lib/reel/score';
import { BEAT, buildReel, reelFileName, REVEAL_AT, sceneAt } from '../../lib/reel/timeline';

function wrapped(cards: Partial<Wrapped['cards']> = {}): Wrapped {
  return {
    version: 1,
    id: 'acme-dev-abc234',
    createdAt: '2026-12-02T10:00:00Z',
    year: 2026,
    site: { url: 'https://acme.dev', hostname: 'acme.dev', domain: 'acme.dev' },
    handle: null,
    profile: { name: 'Acme', category: null, audience: null, oneLiner: null, questions: [], origin: 'llm' },
    status: 'complete',
    cards: {
      shipped: {
        status: 'ok',
        data: {
          year: 2026,
          total: 42,
          estimated: true,
          byKind: { changelog: 30, blog: 12, docs: 0, product: 0 },
          listingEntries: 0,
          highlights: [],
          urlsScanned: 100,
          sitemapDatesUsed: false,
        },
      },
      words: {
        status: 'ok',
        data: {
          pagesRead: 50,
          topWords: [
            { term: 'emails', count: 352, pages: 32 },
            { term: 'send', count: 131, pages: 26 },
          ],
          topPhrases: [],
        },
      },
      ai: {
        status: 'ok',
        data: {
          questions: ['q1', 'q2'],
          answers: [
            {
              engine: 'chatgpt',
              question: 'Best email API?',
              status: 'answered',
              mentioned: true,
              position: 1,
              cited: false,
              products: [],
              sources: [],
              url: 'https://chatgpt.com',
              note: null,
            },
            {
              engine: 'chatgpt',
              question: 'Cheapest email API?',
              status: 'answered',
              mentioned: false,
              position: null,
              cited: false,
              products: [],
              sources: [],
              url: 'https://chatgpt.com',
              note: null,
            },
            {
              engine: 'gemini',
              question: 'Best email API?',
              status: 'failed',
              mentioned: false,
              position: null,
              cited: false,
              products: [],
              sources: [],
              url: 'https://gemini.google.com',
              note: 'n',
            },
          ],
          answered: 2,
          mentioned: 1,
          enginesAnswered: ['chatgpt'],
          enginesFailed: ['gemini'],
          topCompetitors: [],
        },
      } as unknown as Wrapped['cards']['ai'],
      mentions: {
        status: 'ok',
        data: {
          queries: [],
          items: [{ title: 'Acme review', url: 'https://r.example/a', domain: 'r.example', snippet: null }],
        },
      },
      roast: {
        status: 'ok',
        data: { roast: 'Acme said emails a lot. Truly.', prediction: 'In 2027, more.', origin: 'llm' },
      },
      ...cards,
    },
    hook: { value: '42', label: 'things shipped in 2026', approximate: true },
    sources: [],
    usage: { credits: [], creditsTotal: 0, creditsEstimated: false, llm: [], llmCostUsd: 0 },
    timings: [],
    durationMs: 1,
  };
}

describe('buildReel', () => {
  test('plays intro, the five cards and the outro back to back, on the beat grid', () => {
    const reel = buildReel(wrapped(), 'wrapped.example');
    expect(reel.scenes.map((s) => s.kind)).toEqual([
      'intro',
      'shipped',
      'words',
      'ai',
      'mentions',
      'roast',
      'outro',
    ]);
    for (const [i, scene] of reel.scenes.entries()) {
      expect(scene.start).toBe(
        i === 0 ? 0 : (reel.scenes[i - 1]?.start ?? 0) + (reel.scenes[i - 1]?.duration ?? 0),
      );
      expect((scene.start / BEAT) % 1).toBe(0);
    }
    expect(reel.duration).toBe(27.5);
    expect(reel.duration).toBeLessThanOrEqual(30);
  });

  test('the shipped scene gets the month chart and the comparison when there are any', () => {
    const plain = buildReel(wrapped(), 'w.example').scenes[1];
    expect(plain).toMatchObject({ months: null, compare: null });

    const base = wrapped();
    const shipped = base.cards.shipped;
    if (shipped.status !== 'ok') throw new Error('fixture');
    const months = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0];
    const withMonths = wrapped({ shipped: { status: 'ok', data: { ...shipped.data, byMonth: months } } });
    expect(buildReel(withMonths, 'w.example', { percent: 82, others: 140 }).scenes[1]).toMatchObject({
      months,
      compare: 'More than 82% of startups we’ve wrapped',
    });
    const empty = wrapped({
      shipped: { status: 'ok', data: { ...shipped.data, byMonth: Array(12).fill(0) } },
    });
    expect(buildReel(empty, 'w.example').scenes[1]).toMatchObject({ months: null });
  });

  test('carries the facts each scene shows', () => {
    const reel = buildReel(wrapped(), 'wrapped.example');
    expect(reel.scenes[1]).toMatchObject({
      kind: 'shipped',
      total: 42,
      approximate: true,
      chips: ['30 changelog entries', '12 blog posts'],
    });
    expect(reel.scenes[2]).toMatchObject({
      kind: 'words',
      top: 'emails',
      topCount: 352,
      bars: [{ term: 'send', count: 131 }],
    });
    expect(reel.scenes[3]).toMatchObject({
      kind: 'ai',
      mentioned: 1,
      answered: 2,
      rows: [
        { question: 'Best email API?', engine: 'ChatGPT', rank: '#1', hit: true },
        { question: 'Cheapest email API?', engine: 'ChatGPT', rank: 'Not mentioned', hit: false },
      ],
    });
    expect(reel.scenes.at(-1)).toMatchObject({ kind: 'outro', site: 'wrapped.example', name: 'Acme' });
    // The hook is on screen in the first second.
    expect(reel.scenes[0]).toMatchObject({ kind: 'intro', duration: 2 });
    expect(reel.scenes[0]).toHaveProperty('teaser', `about ${wrapped().hook.value} ${wrapped().hook.label}`);
  });

  test('missing cards are left out, not shown empty', () => {
    const none = { status: 'unavailable' as const, note: 'n' };
    const reel = buildReel(wrapped({ shipped: none, ai: none, roast: none }), 'w.example');
    expect(reel.scenes.map((s) => s.kind)).toEqual(['intro', 'words', 'mentions', 'outro']);
    expect(reel.confettiAt).toBeNull();
  });

  test('hits land on each card’s reveal; confetti lands inside the roast', () => {
    const reel = buildReel(wrapped(), 'w.example');
    const cards = reel.scenes.slice(1, -1);
    expect(reel.hits).toEqual(cards.map((s) => s.start + REVEAL_AT));
    const roast = reel.scenes.find((s) => s.kind === 'roast');
    expect(reel.confettiAt).toBeGreaterThan(roast?.start ?? Infinity);
    expect(reel.confettiAt).toBeLessThan((roast?.start ?? 0) + (roast?.duration ?? 0));
  });

  test('sceneAt finds the scene and local time', () => {
    const reel = buildReel(wrapped(), 'w.example');
    expect(sceneAt(reel, 0)).toMatchObject({ index: 0, local: 0 });
    expect(sceneAt(reel, 3.5)).toMatchObject({ index: 1, local: 1.5 });
    expect(sceneAt(reel, reel.duration + 5).scene.kind).toBe('outro');
  });

  test('file name', () => expect(reelFileName(wrapped())).toBe('acme.dev-wrapped-2026.mp4'));
});

describe('score', () => {
  const reel = buildReel(wrapped(), 'w.example');
  const events = score(reel);

  test('stays inside the reel and is sorted', () => {
    expect(events.every((e) => e.t >= 0 && e.t <= reel.duration)).toBe(true);
    expect(events.map((e) => e.t)).toEqual([...events.map((e) => e.t)].sort((a, b) => a - b));
  });

  test('a riser into the drop, a whoosh into every cut, a hit on every reveal', () => {
    expect(events.find((e) => e.sound === 'riser')).toMatchObject({ t: 0, dur: reel.scenes[0]?.duration });
    const whooshes = events.filter((e) => e.sound === 'whoosh').map((e) => e.t + 0.3);
    expect(whooshes).toEqual(reel.scenes.slice(1).map((s) => s.start));
    for (const hit of reel.hits) expect(events.some((e) => e.sound === 'crash' && e.t === hit)).toBe(true);
    const prints = events.filter((e) => e.sound === 'print').map((e) => e.t);
    expect(prints).toEqual(reel.scenes.slice(1, -1).map((s) => s.start));
  });

  test('a drum roll into the confetti, and no kick under the roast before it', () => {
    const roast = reel.scenes.find((s) => s.kind === 'roast');
    const confetti = reel.confettiAt ?? 0;
    expect(events.find((e) => e.sound === 'roll')).toMatchObject({ t: confetti - 2 * BEAT });
    const kicksInRoast = events.filter(
      (e) => e.sound === 'kick' && e.t >= (roast?.start ?? 0) && e.t < confetti,
    );
    expect(kicksInRoast).toEqual([]);
    expect(events.some((e) => e.sound === 'kick' && e.t === confetti)).toBe(true);
  });
});
