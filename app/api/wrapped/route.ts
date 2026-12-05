import { NextResponse } from 'next/server';
import { services } from '@/lib/jobs/container';
import { startWrapped } from '@/lib/jobs/service';
import { clientIp, ipKey } from '@/lib/limits/ip';

/** The job runs in after() for up to the pipeline deadline (240 s by default) plus margin. */
export const maxDuration = 300;

/** Bodies are three short strings; anything bigger is not a real request. */
const MAX_BODY_BYTES = 4_096;

const error = (status: number, code: string, message: string, headers?: HeadersInit) =>
  NextResponse.json({ error: { code, message } }, { status, headers });

/** Starts a Wrapped (or returns a fresh or running one for the same domain). */
export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return error(415, 'unsupported_media_type', 'Send JSON.');
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return error(413, 'too_large', 'That request is too large.');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return error(400, 'invalid_input', 'Enter your startup’s website.');
  }

  const app = services();
  const requester = { key: ipKey(clientIp(request.headers), app.ipSalt) };
  const result = await startWrapped(app, body, requester);
  if (!result.ok) {
    const retry = result.error.retryAfterSeconds;
    return error(
      result.error.status,
      result.error.code,
      result.error.message,
      retry ? { 'Retry-After': String(retry) } : undefined,
    );
  }
  return NextResponse.json(result.value, { status: result.value.cached ? 200 : 202 });
}
