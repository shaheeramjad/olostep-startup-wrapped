import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Checks `Authorization: Bearer <secret>` in constant time. Hashing both sides first gives equal
 * lengths, so timingSafeEqual never throws and the comparison leaks nothing about the secret.
 */
export function isAdmin(authorization: string | null, secret: string | null): boolean {
  if (!secret || !authorization?.startsWith('Bearer ')) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(authorization.slice('Bearer '.length)), digest(secret));
}
