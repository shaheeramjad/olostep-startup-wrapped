import { NextResponse } from 'next/server';
import { submitClaim } from '@/lib/claims/reward';
import { services } from '@/lib/jobs/container';
import { clientIp, ipKey } from '@/lib/limits/ip';

/** A slug, an email and a link; anything bigger is not a real request. */
const MAX_BODY_BYTES = 2_048;

const error = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

/** Claims the share reward for a Wrapped (lib/claims/reward.ts). */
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
    return error(400, 'invalid_input', 'Something went wrong. Please try again.');
  }

  const app = services();
  const result = await submitClaim(app, body, { key: ipKey(clientIp(request.headers), app.ipSalt) });
  if (!result.ok) return error(result.error.status, result.error.code, result.error.message);
  return NextResponse.json(result.value, { status: 201 });
}
