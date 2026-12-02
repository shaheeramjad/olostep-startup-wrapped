import { NextResponse } from 'next/server';
import { services } from '@/lib/jobs/container';
import { startWrapped } from '@/lib/jobs/service';

/** The job runs in after() for up to the pipeline deadline (240 s by default) plus margin. */
export const maxDuration = 300;

/** Starts a Wrapped (or returns a fresh or running one for the same domain). */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const result = await startWrapped(services(), body);
  if (!result.ok) {
    return NextResponse.json(
      { error: { code: result.error.code, message: result.error.message } },
      { status: result.error.status },
    );
  }
  return NextResponse.json(result.value, { status: result.value.cached ? 200 : 202 });
}
