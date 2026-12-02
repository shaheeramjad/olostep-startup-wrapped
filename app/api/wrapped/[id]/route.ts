import { NextResponse } from 'next/server';
import { services } from '@/lib/jobs/container';
import { isValidSlug } from '@/lib/jobs/service';

/** Progress for the polling screen: status and step states only (the page renders the result). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = isValidSlug(id) ? await services().store.getRecord(id) : null;
  if (!record) {
    return NextResponse.json(
      { error: { code: 'not_found', message: 'We couldn’t find that Wrapped.' } },
      { status: 404 },
    );
  }
  return NextResponse.json(
    { slug: record.slug, status: record.status, steps: record.steps, error: record.error ?? null },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
