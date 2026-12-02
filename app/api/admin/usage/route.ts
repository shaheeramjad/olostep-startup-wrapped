import { NextResponse } from 'next/server';
import { services } from '@/lib/jobs/container';
import { isAdmin } from '@/lib/limits/admin';
import { readUsage } from '@/lib/usage/daily';

/**
 * Credits and LLM cost per day, for the maintainers: `Authorization: Bearer $ADMIN_SECRET`.
 * Without ADMIN_SECRET the endpoint does not exist (404), so it cannot be probed.
 */
export async function GET(request: Request) {
  const app = services();
  if (!app.adminSecret) return NextResponse.json({ error: { code: 'not_found' } }, { status: 404 });
  if (!isAdmin(request.headers.get('authorization'), app.adminSecret)) {
    return NextResponse.json(
      { error: { code: 'unauthorized' } },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    );
  }
  const days = Math.min(31, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 7));
  const usage = await readUsage(app.store, app.now(), days);
  const totals = usage.reduce(
    (sum, day) => ({
      started: sum.started + day.started,
      credits: sum.credits + day.credits,
      llmCostUsd: sum.llmCostUsd + day.llmCostUsd,
    }),
    { started: 0, credits: 0, llmCostUsd: 0 },
  );
  return NextResponse.json(
    { store: app.store.kind, dailyCap: app.limits.dailyNewWrapped, totals, days: usage },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
