import { describe, expect, test } from 'vitest';
import { REWARD, placesLeft, reviewClaim, submitClaim } from '../../lib/claims/reward';
import { silentLogger } from '../../lib/log/logger';
import { MemoryStore } from '../../lib/store/memory';
import type { WrappedRecord } from '../../lib/store/types';

const NOW = new Date('2026-12-10T12:00:00Z');

const record = (slug: string, status: WrappedRecord['status'] = 'complete'): WrappedRecord => ({
  slug,
  domain: 'acme.dev',
  url: 'https://acme.dev',
  status,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  steps: {},
  input: {},
});

async function setup(now = NOW) {
  const store = new MemoryStore(() => now.getTime());
  await store.putRecord(record('acme-dev-abc234'), 3600);
  await store.putRecord(record('acme-dev-run234', 'running'), 3600);
  let n = 0;
  const services = { store, now: () => now, randomId: () => `id${++n}`, logger: silentLogger };
  return { store, services };
}

const claim = (over: Record<string, unknown> = {}) => ({
  slug: 'acme-dev-abc234',
  email: ' Founder@Acme.dev ',
  postUrl: 'https://x.com/founder/status/123',
  ...over,
});

describe('share reward', () => {
  test('a valid claim is stored as pending, with the email normalised', async () => {
    const { store, services } = await setup();
    const result = await submitClaim(services, claim(), { key: 'ip1' });
    expect(result).toEqual({ ok: true, value: { id: 'id1', placesLeft: REWARD.cap - 1 } });
    const [stored] = await store.listClaims();
    expect(stored).toMatchObject({
      id: 'id1',
      email: 'founder@acme.dev',
      domain: 'acme.dev',
      status: 'pending',
    });
    expect(await placesLeft(services)).toBe(REWARD.cap - 1);
  });

  test('bad input, unknown or unfinished Wrapped are refused', async () => {
    const { services } = await setup();
    const code = async (body: unknown) => {
      const result = await submitClaim(services, body, { key: 'ip1' });
      return result.ok ? 'ok' : result.error.code;
    };
    expect(await code(claim({ email: 'not-an-email' }))).toBe('invalid_email');
    expect(await code(claim({ postUrl: 'https://example.com/post/1' }))).toBe('invalid_post');
    expect(await code(claim({ postUrl: 'http://x.com/a/status/1' }))).toBe('invalid_post');
    expect(await code(claim({ postUrl: 'https://www.linkedin.com/' }))).toBe('invalid_post');
    expect(await code(claim({ slug: 'acme-dev-run234' }))).toBe('not_found');
    expect(await code(claim({ slug: 'nope' }))).toBe('not_found');
    expect(await code(null)).toBe('not_found');
  });

  test('one claim per account and per post, including twitter.com and www variants', async () => {
    const { services } = await setup();
    expect((await submitClaim(services, claim(), { key: 'a' })).ok).toBe(true);
    const again = await submitClaim(services, claim({ postUrl: 'https://x.com/founder/status/999' }), {
      key: 'b',
    });
    expect(again.ok ? null : again.error.code).toBe('already_claimed');
    const samePost = await submitClaim(
      services,
      claim({ email: 'other@acme.dev', postUrl: 'https://www.twitter.com/Founder/status/123/' }),
      { key: 'c' },
    );
    expect(samePost.ok ? null : samePost.error.code).toBe('post_used');
    // The refused post did not lock the other email.
    expect(
      (
        await submitClaim(
          services,
          claim({ email: 'other@acme.dev', postUrl: 'https://www.linkedin.com/posts/x-1' }),
          { key: 'c' },
        )
      ).ok,
    ).toBe(true);
  });

  test('at most a few claims per network per day', async () => {
    const { services } = await setup();
    for (let i = 0; i < REWARD.perIpPerDay; i++) {
      const result = await submitClaim(
        services,
        claim({ email: `p${i}@a.dev`, postUrl: `https://x.com/p/status/${i}` }),
        { key: 'same' },
      );
      expect(result.ok).toBe(true);
    }
    const over = await submitClaim(
      services,
      claim({ email: 'late@a.dev', postUrl: 'https://x.com/p/status/x' }),
      { key: 'same' },
    );
    expect(over.ok ? null : over.error.code).toBe('rate_limited');
  });

  test('the cap holds, and the form hides when it is reached', async () => {
    const { store, services } = await setup();
    await store.increment('reward:claims', REWARD.cap - 1, 3600);
    expect((await submitClaim(services, claim(), { key: 'a' })).ok).toBe(true);
    const full = await submitClaim(
      services,
      claim({ email: 'b@a.dev', postUrl: 'https://x.com/b/status/2' }),
      { key: 'b' },
    );
    expect(full.ok ? null : full.error.code).toBe('all_claimed');
    expect(await placesLeft(services)).toBe(0);
    // The refused claim left nothing locked behind.
    await reviewClaim(services, { id: 'id1', status: 'rejected' });
    expect(
      (
        await submitClaim(services, claim({ email: 'b@a.dev', postUrl: 'https://x.com/b/status/2' }), {
          key: 'b',
        })
      ).ok,
    ).toBe(true);
  });

  test('closed after 31 January', async () => {
    const { services } = await setup(new Date(REWARD.closesAt));
    const result = await submitClaim(services, claim(), { key: 'a' });
    expect(result.ok ? null : result.error.code).toBe('closed');
    expect(await placesLeft(services)).toBe(0);
  });

  test('review: granted is final; rejected gives the place, email and post back', async () => {
    const { store, services } = await setup();
    await submitClaim(services, claim(), { key: 'a' });
    const granted = await reviewClaim(services, { id: 'id1', status: 'granted' });
    expect(granted.ok && granted.value).toMatchObject({ status: 'granted', reviewedAt: NOW.toISOString() });
    const twice = await reviewClaim(services, { id: 'id1', status: 'rejected' });
    expect(twice.ok ? null : twice.error.status).toBe(409);
    expect(await placesLeft(services)).toBe(REWARD.cap - 1);

    await submitClaim(services, claim({ email: 'x@a.dev', postUrl: 'https://x.com/x/status/5' }), {
      key: 'b',
    });
    await reviewClaim(services, { id: 'id2', status: 'rejected' });
    expect(await placesLeft(services)).toBe(REWARD.cap - 1);
    expect(
      (
        await submitClaim(services, claim({ email: 'x@a.dev', postUrl: 'https://x.com/x/status/5' }), {
          key: 'b',
        })
      ).ok,
    ).toBe(true);
    expect((await store.listClaims()).map((c) => [c.id, c.status])).toEqual([
      ['id1', 'granted'],
      ['id2', 'rejected'],
      ['id3', 'pending'],
    ]);

    const missing = await reviewClaim(services, { id: 'nope', status: 'granted' });
    expect(missing.ok ? null : missing.error.status).toBe(404);
    const bad = await reviewClaim(services, { id: 'id3', status: 'maybe' });
    expect(bad.ok ? null : bad.error.status).toBe(400);
  });
});
