import { createHash } from 'node:crypto';

/**
 * The client's IP, from the platform's proxy headers. On Vercel, `x-forwarded-for` is set by the
 * edge and its first entry is the client. Returns null when there is no proxy header (local dev).
 */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return headers.get('x-real-ip')?.trim() || null;
}

/**
 * A short, salted hash of the IP: enough to rate limit, useless to identify anyone. Raw IPs are never
 * stored or logged. Set IP_HASH_SALT in production so hashes cannot be reversed by brute force.
 */
export function ipKey(ip: string | null, salt: string): string {
  return createHash('sha256')
    .update(`${salt}:${ip ?? 'unknown'}`)
    .digest('hex')
    .slice(0, 16);
}
