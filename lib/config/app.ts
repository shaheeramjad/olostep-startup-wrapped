/**
 * Public links and the site's own URL. Values that differ per deployment come from env; the rest
 * are Olostep's public pages, checked against docs.olostep.com on 2026-12-02.
 */
export const LINKS = {
  repo: process.env.NEXT_PUBLIC_REPO_URL || 'https://github.com/shaheeramjad/olostep-startup-wrapped',
  olostep: 'https://www.olostep.com',
  docs: 'https://docs.olostep.com',
  apiKeys: 'https://www.olostep.com/dashboard/api-keys',
  geoDocs: 'https://docs.olostep.com/examples/geo',
} as const;

/** Credits a new Olostep account starts with (docs: "500 free credits, no credit card"). */
export const FREE_CREDITS = 500;

/** Absolute base URL, for share links and Open Graph images. */
export function siteUrl(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return `http://localhost:${env.PORT ?? 3000}`;
}
