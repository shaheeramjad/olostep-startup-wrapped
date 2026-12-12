import { NextResponse } from 'next/server';
import { services } from '@/lib/jobs/container';
import { clientIp, ipKey } from '@/lib/limits/ip';
import { recordShare } from '@/lib/usage/daily';
import { parseShareChannel } from '@/lib/usage/share';

/** `{ "channel": "x" }` and nothing else; anything bigger is not a real request. */
const MAX_BODY_BYTES = 256;

/**
 * Counts a share click on a Wrapped page (components/ShareBar.tsx). Always answers 204: a click
 * that is not counted is not an error the visitor should see.
 */
export async function POST(request: Request) {
  const text = await request.text();
  if (text.length <= MAX_BODY_BYTES) {
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: not counted.
    }
    const channel = parseShareChannel(body);
    if (channel) {
      const app = services();
      await recordShare(app.store, app.now(), channel, {
        key: ipKey(clientIp(request.headers), app.ipSalt),
        perIpPerDay: app.limits.sharesPerIpPerDay,
      }).catch((error: unknown) => app.logger.warn('share not counted', { error: String(error) }));
    }
  }
  return new NextResponse(null, { status: 204 });
}
