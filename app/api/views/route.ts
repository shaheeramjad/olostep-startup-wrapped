import { NextResponse } from 'next/server';
import { services } from '@/lib/jobs/container';
import { clientIp, ipKey } from '@/lib/limits/ip';
import { recordView } from '@/lib/usage/daily';
import { parseSource } from '@/lib/usage/source';

/** `{ "source": "dm" }` and nothing else; anything bigger is not a real request. */
const MAX_BODY_BYTES = 256;

/**
 * Counts a visit that landed on a Wrapped page (components/SourceTracker.tsx sends it once per
 * visit). Always answers 204: a view that is not counted is not an error the visitor should see.
 */
export async function POST(request: Request) {
  const text = await request.text();
  if (text.length <= MAX_BODY_BYTES) {
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: counted as direct below, like any unknown source.
    }
    const app = services();
    const { source } = parseSource(body);
    await recordView(app.store, app.now(), source, {
      key: ipKey(clientIp(request.headers), app.ipSalt),
      perIpPerDay: app.limits.viewsPerIpPerDay,
    }).catch((error: unknown) => app.logger.warn('view not counted', { error: String(error) }));
  }
  return new NextResponse(null, { status: 204 });
}
