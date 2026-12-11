/**
 * Where a new Wrapped came from, so the launch can see which posts and channels bring wraps.
 *
 * - `source`: the channel. A `?ref=` (or `utm_source=`) on the link wins; otherwise the referring
 *   site (t.co → x, lnkd.in → linkedin...); otherwise `direct`. Only the names below are counted,
 *   anything else is `other`, so nobody can fill the store with made-up keys.
 * - `entry`: the first page of the visit. `receipt` means someone opened a shared Wrapped and then
 *   made their own: the share loop working.
 *
 * Pure: the browser part (components/SourceTracker.tsx) calls `detectSource`, the server checks
 * what it is sent with `parseSource`.
 */

export const SOURCES = ['x', 'linkedin', 'whatsapp', 'dm', 'email', 'community', 'other', 'direct'] as const;
export type Source = (typeof SOURCES)[number];

export const ENTRIES = ['home', 'receipt'] as const;
export type Entry = (typeof ENTRIES)[number];

export interface Origin {
  source: Source;
  entry: Entry;
}

/** Names people put in links, mapped to a source. */
const REF_ALIASES: Record<string, Source> = {
  x: 'x',
  twitter: 'x',
  tw: 'x',
  linkedin: 'linkedin',
  li: 'linkedin',
  whatsapp: 'whatsapp',
  wa: 'whatsapp',
  dm: 'dm',
  email: 'email',
  newsletter: 'email',
  community: 'community',
  slack: 'community',
  discord: 'community',
};

/** Referring hosts, mapped to a source. Subdomains count (www., m., mobile.). */
const REFERRER_HOSTS: [string, Source][] = [
  ['t.co', 'x'],
  ['x.com', 'x'],
  ['twitter.com', 'x'],
  ['linkedin.com', 'linkedin'],
  ['lnkd.in', 'linkedin'],
  ['whatsapp.com', 'whatsapp'],
  ['wa.me', 'whatsapp'],
];

const isSource = (value: unknown): value is Source => SOURCES.includes(value as Source);
const isEntry = (value: unknown): value is Entry => ENTRIES.includes(value as Entry);

/** A `?ref=` value to a source; unknown names are `other`. */
export function sourceFromRef(ref: string): Source {
  return REF_ALIASES[ref.trim().toLowerCase()] ?? 'other';
}

function sourceFromReferrer(referrer: string, ownHost: string): Source | null {
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host === ownHost) return null;
  const match = REFERRER_HOSTS.find(([known]) => host === known || host.endsWith(`.${known}`));
  return match ? match[1] : 'other';
}

/** The origin of a visit, from its first page: its URL and `document.referrer`. */
export function detectSource(landing: string, referrer: string): Origin {
  const url = new URL(landing);
  const ref = url.searchParams.get('ref') ?? url.searchParams.get('utm_source');
  const source =
    (ref ? sourceFromRef(ref) : null) ??
    (referrer ? sourceFromReferrer(referrer, url.hostname.toLowerCase()) : null) ??
    'direct';
  return { source, entry: url.pathname.startsWith('/w/') ? 'receipt' : 'home' };
}

/** What the server accepts from the client: anything unexpected counts as unknown, never an error. */
export function parseSource(value: unknown): Origin {
  const v = (value ?? {}) as { source?: unknown; entry?: unknown };
  return { source: isSource(v.source) ? v.source : 'direct', entry: isEntry(v.entry) ? v.entry : 'home' };
}

/** Adds `?ref=` to a link we hand out, so visits from it are counted under that source. */
export function withRef(url: string, ref: Source): string {
  const u = new URL(url);
  u.searchParams.set('ref', ref);
  return u.toString();
}
