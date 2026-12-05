/**
 * Sites we never make a Wrapped for. Social networks are out of scope (we never scrape
 * profiles); shorteners hide the real target. Extend with BLOCKED_DOMAINS (comma-separated).
 */
export const DEFAULT_BLOCKED_DOMAINS: readonly string[] = [
  // Social networks and profile hosts
  'x.com',
  'twitter.com',
  'linkedin.com',
  'facebook.com',
  'instagram.com',
  'threads.net',
  'tiktok.com',
  'youtube.com',
  'reddit.com',
  'pinterest.com',
  'snapchat.com',
  'bsky.app',
  'mastodon.social',
  // URL shorteners
  'bit.ly',
  't.co',
  'tinyurl.com',
  'goo.gl',
  'ow.ly',
  'lnkd.in',
  'buff.ly',
  'rebrand.ly',
  'is.gd',
];

export function parseBlocklist(extra: string | undefined): string[] {
  const added = (extra ?? '')
    .split(',')
    .map((d) =>
      d
        .trim()
        .toLowerCase()
        .replace(/^\*?\./, ''),
    )
    .filter(Boolean);
  return [...new Set([...DEFAULT_BLOCKED_DOMAINS, ...added])];
}

/** True when the hostname is a blocked domain or any subdomain of one. */
export function isBlocked(hostname: string, blocklist: readonly string[]): boolean {
  const host = hostname.toLowerCase();
  return blocklist.some((domain) => host === domain || host.endsWith(`.${domain}`));
}
