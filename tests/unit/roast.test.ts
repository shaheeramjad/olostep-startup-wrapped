import { describe, expect, test } from 'vitest';
import {
  buildRoastFacts,
  checkRoast,
  fallbackRoast,
  otherCompanyNames,
  writeRoast,
  type RoastInput,
} from '../../lib/pipeline/steps/roast';
import type { StartupProfile } from '../../lib/pipeline/types';
import { fakeLlm, makeCtx } from '../helpers/fakes';

const profile: StartupProfile = {
  name: 'Acme',
  category: 'email api',
  audience: 'developers',
  oneLiner: 'Email for developers.',
  questions: [],
  origin: 'llm',
};
const input: RoastInput = {
  profile,
  year: 2026,
  shipped: {
    status: 'ok',
    data: {
      year: 2026,
      total: 44,
      estimated: true,
      byKind: { changelog: 44, blog: 0, docs: 0, product: 0 },
      listingEntries: 44,
      highlights: [],
      urlsScanned: 1,
      sitemapDatesUsed: false,
    },
  },
  words: {
    status: 'ok',
    data: {
      pagesRead: 3,
      topWords: [{ term: 'emails', count: 459, pages: 3 }],
      topPhrases: [{ term: 'send emails', count: 9, pages: 2 }],
    },
  },
  ai: {
    status: 'ok',
    data: {
      questions: ['q'],
      answers: [
        {
          engine: 'chatgpt',
          question: 'q',
          status: 'answered',
          mentioned: true,
          position: 2,
          brands: ['Postbox'],
          sources: [],
        },
      ],
      answered: 3,
      mentioned: 2,
      enginesAnswered: ['chatgpt'],
      enginesFailed: [],
      topCompetitors: [{ name: 'Postbox', count: 1 }],
    },
  },
  mentions: { status: 'unavailable', note: 'n' },
};
const facts = buildRoastFacts(input);
const good = {
  roast: 'Acme said “emails” 459 times this year, which is a lot even for an email API.',
  prediction: 'In 2027, Acme learns a second word.',
};

describe('roast facts', () => {
  test('only collected facts, only non-zero counts, no competitor names', () => {
    expect(facts).toEqual({
      startup: 'Acme',
      year: 2026,
      category: 'email api',
      whatItDoes: 'Email for developers.',
      shippedThisYear: { total: 44, approximate: true, changelogEntries: 44, latestTitles: [] },
      mostUsedWords: [{ word: 'emails', times: 459 }],
      favouritePhrases: ['send emails'],
      aiAssistants: { answersMentioningYou: 2, answersTotal: 3 },
    });
    expect(JSON.stringify(facts)).not.toContain('Postbox');
    expect(otherCompanyNames(input.ai)).toEqual(['Postbox']);
  });
});

describe('checkRoast', () => {
  test('accepts a kind, fact-based line', () => expect(checkRoast(good, facts, ['Postbox'])).toBeNull());

  test.each([
    [{ ...good, roast: 'Too short' }, 'roast length'],
    [{ ...good, roast: 'x'.repeat(200) }, 'roast length'],
    [{ ...good, prediction: 'Next year Acme wins.' }, 'prediction format'],
    [
      { ...good, roast: 'Acme’s founders really love the word emails, said it 459 times.' },
      'a banned word or topic',
    ],
    [
      { ...good, roast: 'Acme raised more funding than emails sent, or so it seems.' },
      'a banned word or topic',
    ],
    [
      { ...good, roast: 'Acme said emails 459 times; read it at https://acme.dev now.' },
      'a link, handle or hashtag',
    ],
    [
      { ...good, roast: 'Acme shipped 50 things and still found time for more emails.' },
      'a number (50) that is not in the facts',
    ],
    [
      { ...good, roast: 'ChatGPT keeps recommending Postbox before Acme, which is rude.' },
      'another company’s name',
    ],
  ])('rejects %o', (output, reason) => expect(checkRoast(output, facts, ['Postbox'])).toBe(reason));

  test('the race to ship is not a banned topic', () => {
    expect(
      checkRoast(
        { ...good, roast: 'Acme treated 2026 like a race to ship, with about 44 entries to show for it.' },
        facts,
        [],
      ),
    ).toBeNull();
  });
});

test('an estimate must be hedged', () => {
  const exact = {
    ...good,
    roast: 'Acme shipped 44 things this year and still answered every email in time.',
  };
  expect(checkRoast(exact, facts, [])).toBe('an estimate presented as an exact number');
  expect(checkRoast({ ...exact, roast: exact.roast.replace('44', 'about 44') }, facts, [])).toBeNull();
});

describe('fallbackRoast', () => {
  test('uses only facts, and says "about" for estimates', () => {
    expect(fallbackRoast(input).roast).toBe(
      'Acme shipped about 44 things in 2026 and still found time to tweak the homepage.',
    );
    const noShip = { ...input, shipped: { status: 'unavailable', note: '' } as const };
    expect(fallbackRoast(noShip).roast).toBe('Acme’s website said “emails” 459 times this year. We get it.');
    expect(fallbackRoast({ ...noShip, words: { status: 'unavailable', note: '' } }).roast).toBe(
      'Acme spent 2026 building quietly. The website is still catching up.',
    );
    for (const variant of [input, noShip])
      expect(checkRoast(fallbackRoast(variant), buildRoastFacts(variant), [])).toBeNull();
  });
});

describe('writeRoast', () => {
  const bad = { roast: 'Acme shipped 50 things.', prediction: 'nope' };

  test('first candidate that passes the checks and moderation wins', async () => {
    const llm = fakeLlm({
      roast: () => ({ candidates: [bad, good] }),
      moderation: () => ({ safe: true, reason: 'fine' }),
    });
    const ctx = makeCtx({ llm });
    expect(await writeRoast(ctx, input)).toEqual({ ok: true, value: { ...good, origin: 'llm' } });
    expect(ctx.ledger.llm.map((e) => e.task)).toEqual(['roast', 'moderation']);
  });

  test('moderation rejects the first passing candidate -> the next one is reviewed', async () => {
    const second = { ...good, roast: 'Acme wrote “emails” 459 times, and every one of them was delivered.' };
    const llm = fakeLlm({
      roast: () => ({ candidates: [good, second] }),
      moderation: [() => ({ safe: false, reason: 'too sharp' }), () => ({ safe: true, reason: 'ok' })],
    });
    expect(await writeRoast(makeCtx({ llm }), input)).toEqual({
      ok: true,
      value: { ...second, origin: 'llm' },
    });
  });

  test('all candidates fail the checks -> regenerate once with the reason', async () => {
    const llm = fakeLlm({
      roast: [() => ({ candidates: [bad] }), () => ({ candidates: [good] })],
      moderation: () => ({ safe: true, reason: 'ok' }),
    });
    expect(await writeRoast(makeCtx({ llm }), input)).toMatchObject({ ok: true, value: { origin: 'llm' } });
    expect(llm.requests[1]?.prompt).toContain('previous attempt was rejected');
  });

  test('fails closed: moderation error or LLM error -> safe fallback', async () => {
    const modDown = fakeLlm({
      roast: () => ({ candidates: [good] }),
      moderation: () => ({ kind: 'network', message: 'down' }),
    });
    expect(await writeRoast(makeCtx({ llm: modDown }), input)).toMatchObject({
      ok: true,
      value: { origin: 'fallback' },
    });
    const llmDown = fakeLlm({ roast: () => ({ kind: 'rate_limit', message: 'slow down' }) });
    expect(await writeRoast(makeCtx({ llm: llmDown }), input)).toMatchObject({
      ok: true,
      value: { origin: 'fallback' },
    });
    const alwaysBad = fakeLlm({ roast: () => ({ candidates: [bad] }) });
    expect(await writeRoast(makeCtx({ llm: alwaysBad }), input)).toMatchObject({
      ok: true,
      value: { origin: 'fallback' },
    });
  });
});
