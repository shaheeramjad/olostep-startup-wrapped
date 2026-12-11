/** URL helpers shared by steps. */

/** Scheme + host (no `www.`) + path without trailing slash; drops query and hash, for deduplication. */
export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.hostname.toLowerCase().replace(/^www\./, '')}${parsed.pathname.replace(/\/+$/, '') || '/'}`;
  } catch {
    return url;
  }
}

/** Registrable-domain check on a URL host: true for the domain itself and its subdomains. */
export function isOnDomain(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

const TRACKING = /^(utm_\w+|ref|ref_src|fbclid|gclid|mc_cid|mc_eid)$/i;

/** Removes tracking parameters (e.g. `?utm_source=chatgpt.com`) so links display and dedupe cleanly. */
export function stripTracking(url: string): string {
  try {
    const parsed = new URL(url);
    for (const key of [...parsed.searchParams.keys()])
      if (TRACKING.test(key)) parsed.searchParams.delete(key);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** ISO 639-1 codes sites use as path prefixes for translations. English (`en`, `en-gb`, …) is not here. */
export const LOCALE_CODES = [
  'ar',
  'bg',
  'bn',
  'cs',
  'da',
  'de',
  'el',
  'es',
  'et',
  'fa',
  'fi',
  'fil',
  'fr',
  'he',
  'hi',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'lt',
  'lv',
  'ms',
  'nb',
  'nl',
  'no',
  'pl',
  'pt',
  'ro',
  'ru',
  'sk',
  'sl',
  'sr',
  'sv',
  'th',
  'tr',
  'uk',
  'ur',
  'vi',
  'zh',
] as const;
const LOCALE_SEGMENT = new RegExp(`^(${LOCALE_CODES.join('|')})(-[a-z0-9]{2,4})?$`, 'i');

/** True for translated pages such as `/pt-BR/features` or `/de/blog/x`: counting them would double-count. */
export function isTranslatedPath(url: string): boolean {
  try {
    const first = new URL(url).pathname.split('/').filter(Boolean)[0] ?? '';
    return LOCALE_SEGMENT.test(first);
  } catch {
    return false;
  }
}

/** Crawl exclusions for translated sections, in the crawl endpoint's glob syntax. */
export const TRANSLATED_PATH_GLOBS: readonly string[] = LOCALE_CODES.flatMap((code) => [
  `/${code}/**`,
  `/${code}-*/**`,
]);

/**
 * Same-site links in a page's markdown (`[Releases](/releases/stable)`), as absolute URLs without
 * query or hash. The site map can miss a section from one run to the next (zed.dev's /releases), and
 * the homepage's own nav still links to it.
 */
export function siteLinks(markdown: string, baseUrl: string, domain: string): string[] {
  const links = new Set<string>();
  for (const [, href] of markdown.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    try {
      const url = new URL(href ?? '', baseUrl);
      if (!/^https?:$/.test(url.protocol) || !isOnDomain(url.href, domain)) continue;
      links.add(normalizeUrl(url.href));
    } catch {
      // Not a URL.
    }
  }
  return [...links];
}
