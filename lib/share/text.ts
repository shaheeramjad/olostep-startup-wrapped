import type { Comparison } from '../compare';
import type { Hook, Wrapped } from '../pipeline/types';
import { withRef } from '../usage/source';

/** Words people see when sharing, and the alt text of the share images. Pure. */

/** `about 67` for estimates, `67` otherwise. Estimates are never shown as exact. */
export function hookValue(hook: Hook): string {
  return hook.approximate ? `about ${hook.value}` : hook.value;
}

/** Long domains are shortened in the middle so they fit the share image: `very-long…domain.com`. */
export function shortDomain(domain: string, max = 28): string {
  if (domain.length <= max) return domain;
  const keep = max - 1;
  return `${domain.slice(0, Math.ceil(keep / 2))}…${domain.slice(domain.length - Math.floor(keep / 2))}`;
}

/** The first sentence of the roast, for images where two lines is the limit. */
export function firstSentence(text: string): string {
  const match = /^.+?[.!?](?=\s|$)/.exec(text.trim());
  return (match?.[0] ?? text).trim();
}

export function displayName(wrapped: Wrapped): string {
  return wrapped.profile.name || wrapped.site.domain;
}

/** Olostep on X. Posts must tag it to qualify for the share reward (lib/claims/reward.ts). */
export const OLOSTEP_X = '@olostep';

/** "Shipped more than 95% of the 40 startups wrapped so far." */
export function rankSentence(c: Comparison): string {
  return `Shipped more than ${c.percent}% of the ${c.others.toLocaleString('en-US')} startups wrapped so far.`;
}

/**
 * The words of a post. `rank` is only passed when it flatters (`bragRank` in lib/compare.ts). `x` tags Olostep's handle, which the reward needs. LinkedIn can't take
 * prefilled text, so its caption is copied to the clipboard and the visitor adds the tag there
 * (typing @Olostep and picking the company page is the only way LinkedIn makes a tag).
 */
export function shareText(
  wrapped: Wrapped,
  rank?: Comparison | null,
  network: 'x' | 'linkedin' = 'x',
): string {
  const made = network === 'x' ? `Made with ${OLOSTEP_X}` : 'Made with Olostep.';
  return [
    `${displayName(wrapped)}’s ${wrapped.year}, wrapped: ${hookValue(wrapped.hook)} ${wrapped.hook.label}.`,
    rank ? rankSentence(rank) : null,
    made,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Each link carries its own `?ref=`, so wraps made from shared posts are counted per platform. */
export function shareLinks(pageUrl: string, text: string): { x: string; linkedin: string } {
  const on = (ref: 'x' | 'linkedin') => encodeURIComponent(withRef(pageUrl, ref));
  return {
    x: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${on('x')}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${on('linkedin')}`,
  };
}

export function imageAlt(wrapped: Wrapped): string {
  const roast = wrapped.cards.roast.status === 'ok' ? ` Roast: ${wrapped.cards.roast.data.roast}` : '';
  return `${wrapped.site.domain}’s ${wrapped.year} Wrapped: ${hookValue(wrapped.hook)} ${wrapped.hook.label}.${roast}`;
}

/** "today", "yesterday", "3 days ago". */
export function madeAgo(createdAt: string, now: Date): string {
  const days = Math.floor((now.getTime() - new Date(createdAt).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}
