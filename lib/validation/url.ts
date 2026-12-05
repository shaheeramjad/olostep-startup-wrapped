import { lookup } from 'node:dns/promises';
import { parse as parseDomain } from 'tldts';
import { err, ok, type Result } from '../result';
import { isBlocked } from './blocklist';
import { isNonPublicIp } from './ip';

/**
 * Turns what a founder typed into a safe, public website we can send to Olostep.
 *
 * Our server never fetches the URL itself (Olostep does), but we still refuse anything that
 * is not a public http(s) website: other schemes, IP literals, local or unknown suffixes,
 * odd ports, embedded credentials, blocked domains, and hostnames resolving to private
 * addresses (SSRF protection; the DNS check runs on every request, not once, against rebinding).
 */

export type UrlErrorCode =
  | 'empty'
  | 'too_long'
  | 'invalid'
  | 'scheme'
  | 'credentials'
  | 'port'
  | 'ip_address'
  | 'not_public'
  | 'blocked'
  | 'not_found'
  | 'private_address';

export interface UrlValidationError {
  code: UrlErrorCode;
  /** Short, user-facing copy. */
  message: string;
}

export interface StartupSite {
  /** `https://<hostname>`; paths and queries are dropped. */
  url: string;
  hostname: string;
  /** Registrable domain (e.g. `acme.co.uk`, `acme.vercel.app`): the cache key and the name we look for. */
  domain: string;
  /** Domain label without its suffix, e.g. `acme`. A fallback display name. */
  label: string;
}

const MESSAGES: Record<UrlErrorCode, string> = {
  empty: 'Enter your startup’s website.',
  too_long: 'That address is too long.',
  invalid: 'That doesn’t look like a website address.',
  scheme: 'Use a website address that starts with http:// or https://.',
  credentials: 'Remove the username and password from the address.',
  port: 'Use the site’s normal address, without a port number.',
  ip_address: 'Use the site’s domain name, not an IP address.',
  not_public: 'That address isn’t a public website.',
  blocked: 'We only make a Wrapped from a startup’s own website, not social profiles or short links.',
  not_found: 'We couldn’t find that website. Check the spelling.',
  private_address: 'That address isn’t a public website.',
};

const fail = (code: UrlErrorCode): Result<never, UrlValidationError> =>
  err({ code, message: MESSAGES[code] });

const EXPLICIT_SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
const OPAQUE_SCHEME = /^(javascript|data|file|mailto|ftp|vbscript|blob|about|chrome|tel|sms|ws|wss):/i;

/** Synchronous checks: shape, scheme, host, suffix, blocklist. No network. */
export function parseStartupUrl(
  raw: string,
  blocklist: readonly string[],
): Result<StartupSite, UrlValidationError> {
  const input = raw.trim();
  if (!input) return fail('empty');
  if (input.length > 2048) return fail('too_long');

  const scheme = EXPLICIT_SCHEME.exec(input)?.[1]?.toLowerCase();
  if (scheme && scheme !== 'http' && scheme !== 'https') return fail('scheme');
  if (!scheme && OPAQUE_SCHEME.test(input)) return fail('scheme');

  let url: URL;
  try {
    url = new URL(scheme ? input : `https://${input}`);
  } catch {
    return fail('invalid');
  }
  if (url.username || url.password) return fail('credentials');
  if (url.port) return fail('port');

  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || hostname.length > 253) return fail('invalid');
  // The URL parser normalises decimal, octal and hex IPv4 forms (e.g. 0x7f.1) to dotted quads.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith('[')) return fail('ip_address');

  const parsed = parseDomain(hostname, { allowPrivateDomains: true });
  if (parsed.isIp) return fail('ip_address');
  if (!parsed.domain || !parsed.publicSuffix || !(parsed.isIcann || parsed.isPrivate))
    return fail('not_public');
  if (isBlocked(hostname, blocklist)) return fail('blocked');

  return ok({
    url: `https://${hostname}`,
    hostname,
    domain: parsed.domain,
    label: parsed.domainWithoutSuffix ?? parsed.domain,
  });
}

export type Resolver = (hostname: string) => Promise<string[]>;

export const dnsResolver: Resolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);

/** Full validation: the synchronous checks, then DNS, rejecting any private address. */
export async function validateStartupUrl(
  raw: string,
  options: { blocklist: readonly string[]; resolve?: Resolver },
): Promise<Result<StartupSite, UrlValidationError>> {
  const parsed = parseStartupUrl(raw, options.blocklist);
  if (!parsed.ok) return parsed;

  let addresses: string[];
  try {
    addresses = await (options.resolve ?? dnsResolver)(parsed.value.hostname);
  } catch {
    return fail('not_found');
  }
  if (addresses.length === 0) return fail('not_found');
  if (addresses.some(isNonPublicIp)) return fail('private_address');
  return parsed;
}
