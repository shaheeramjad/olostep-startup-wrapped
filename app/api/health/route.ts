import { NextResponse } from 'next/server';
import pkg from '@/package.json' with { type: 'json' };
import { services } from '@/lib/jobs/container';

/** Liveness for uptime checks. Reports configuration presence, never values. */
export async function GET() {
  const app = services();
  return NextResponse.json(
    {
      status: 'ok',
      version: pkg.version,
      demo: app.demo,
      store: app.store.kind,
      olostepKey: Boolean(process.env.OLOSTEP_API_KEY),
      llmKey: Boolean(process.env.ANTHROPIC_API_KEY),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
