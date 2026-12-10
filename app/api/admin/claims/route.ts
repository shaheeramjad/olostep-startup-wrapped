import { NextResponse } from 'next/server';
import { REWARD, placesLeft, reviewClaim } from '@/lib/claims/reward';
import { services } from '@/lib/jobs/container';
import { isAdmin } from '@/lib/limits/admin';

/**
 * Share-reward claims, for whoever adds the credits: `Authorization: Bearer $ADMIN_SECRET`.
 *
 * - `GET` lists claims, oldest first; `?status=pending` (or granted, rejected) filters them.
 * - `POST { "id": "…", "status": "granted" | "rejected" }` records the review. Rejecting gives the
 *   place back, so the person can fix their post and claim again.
 *
 * Without ADMIN_SECRET the endpoint does not exist (404), so it cannot be probed.
 */
function guard(request: Request) {
  const app = services();
  if (!app.adminSecret) return NextResponse.json({ error: { code: 'not_found' } }, { status: 404 });
  if (!isAdmin(request.headers.get('authorization'), app.adminSecret)) {
    return NextResponse.json(
      { error: { code: 'unauthorized' } },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    );
  }
  return null;
}

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  const app = services();
  const status = new URL(request.url).searchParams.get('status');
  const claims = (await app.store.listClaims()).filter((claim) => !status || claim.status === status);
  return NextResponse.json(
    { reward: REWARD, placesLeft: await placesLeft(app), count: claims.length, claims },
    { headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  const body: unknown = await request.json().catch(() => null);
  const result = await reviewClaim(services(), body);
  if (!result.ok) {
    return NextResponse.json(
      { error: { message: result.error.message } },
      { status: result.error.status, headers: NO_STORE },
    );
  }
  return NextResponse.json({ claim: result.value }, { headers: NO_STORE });
}
