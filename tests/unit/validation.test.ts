import { describe, expect, test } from 'vitest';
import { DEFAULT_BLOCKED_DOMAINS, isBlocked, parseBlocklist } from '../../lib/validation/blocklist';
import { isNonPublicIp } from '../../lib/validation/ip';
import { parseStartupUrl, validateStartupUrl, type UrlErrorCode } from '../../lib/validation/url';

const blocklist = parseBlocklist(undefined);
const publicDns = async () => ['93.184.216.34'];

describe('parseStartupUrl', () => {
  test.each([
    ['acme.dev', 'https://acme.dev', 'acme.dev'],
    ['  https://Acme.Dev/pricing?x=1#top ', 'https://acme.dev', 'acme.dev'],
    ['http://www.acme.co.uk/', 'https://www.acme.co.uk', 'acme.co.uk'],
    ['acme.dev.', 'https://acme.dev', 'acme.dev'],
    ['my-app.vercel.app', 'https://my-app.vercel.app', 'my-app.vercel.app'],
    ['docs.acme.dev', 'https://docs.acme.dev', 'acme.dev'],
  ])('%s -> %s (domain %s)', (input, url, domain) => {
    const result = parseStartupUrl(input, blocklist);
    expect(result).toMatchObject({ ok: true, value: { url, domain } });
  });

  test.each<[string, UrlErrorCode]>([
    ['', 'empty'],
    ['   ', 'empty'],
    [`https://${'a'.repeat(2050)}.com`, 'too_long'],
    ['javascript:alert(1)', 'scheme'],
    ['file:///etc/passwd', 'scheme'],
    ['ftp://acme.dev', 'scheme'],
    ['data:text/html,hi', 'scheme'],
    ['gopher://acme.dev', 'scheme'],
    ['https://user:pass@acme.dev', 'credentials'],
    ['https://acme.dev:8080', 'port'],
    ['localhost:3000', 'port'],
    ['http://localhost', 'not_public'],
    ['http://intranet', 'not_public'],
    ['https://printer.local', 'not_public'],
    ['https://db.internal', 'not_public'],
    ['https://127.0.0.1', 'ip_address'],
    ['http://2130706433', 'ip_address'],
    ['http://0x7f.1', 'ip_address'],
    ['http://0177.0.0.1', 'ip_address'],
    ['http://[::1]', 'ip_address'],
    ['http://169.254.169.254/latest/meta-data', 'ip_address'],
    ['https://x.com/acme', 'blocked'],
    ['https://www.linkedin.com/company/acme', 'blocked'],
    ['https://bit.ly/abc', 'blocked'],
    ['https://ex ample.com', 'invalid'],
  ])('%s is rejected (%s)', (input, code) => {
    const result = parseStartupUrl(input, blocklist);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(code);
      expect(result.error.message.length).toBeGreaterThan(10);
    }
  });
});

describe('validateStartupUrl (DNS)', () => {
  test('accepts a host that resolves to public addresses', async () => {
    await expect(validateStartupUrl('acme.dev', { blocklist, resolve: publicDns })).resolves.toMatchObject({
      ok: true,
    });
  });

  test.each([['10.0.0.5'], ['127.0.0.1'], ['169.254.169.254'], ['::1'], ['fd00::1'], ['::ffff:192.168.1.1']])(
    'rejects a host resolving to %s (DNS rebinding to private ranges)',
    async (address) => {
      const result = await validateStartupUrl('acme.dev', {
        blocklist,
        resolve: async () => ['93.184.216.34', address],
      });
      expect(result).toMatchObject({ ok: false, error: { code: 'private_address' } });
    },
  );

  test('a host that does not resolve is "not found"', async () => {
    const failing = async () => {
      throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
    };
    await expect(validateStartupUrl('nope.dev', { blocklist, resolve: failing })).resolves.toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
    await expect(
      validateStartupUrl('nope.dev', { blocklist, resolve: async () => [] }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'not_found' } });
  });

  test('never resolves DNS for input that fails the synchronous checks', async () => {
    let resolved = false;
    await validateStartupUrl('http://localhost', {
      blocklist,
      resolve: async () => {
        resolved = true;
        return [];
      },
    });
    expect(resolved).toBe(false);
  });
});

describe('isNonPublicIp', () => {
  test.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.0.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fc00::1',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '::ffff:10.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::a00:1',
    'not-an-ip',
  ])('%s is not public', (ip) => expect(isNonPublicIp(ip)).toBe(true));
  test.each(['93.184.216.34', '1.1.1.1', '172.32.0.1', '2606:4700::1111', '::ffff:1.1.1.1'])(
    '%s is public',
    (ip) => expect(isNonPublicIp(ip)).toBe(false),
  );
});

describe('blocklist', () => {
  test('blocks the domain and its subdomains only', () => {
    expect(isBlocked('x.com', DEFAULT_BLOCKED_DOMAINS)).toBe(true);
    expect(isBlocked('mobile.x.com', DEFAULT_BLOCKED_DOMAINS)).toBe(true);
    expect(isBlocked('box.com', DEFAULT_BLOCKED_DOMAINS)).toBe(false);
  });
  test('BLOCKED_DOMAINS adds to the defaults', () => {
    const list = parseBlocklist(' Example.com, *.evil.dev ,,');
    expect(list).toEqual(expect.arrayContaining(['example.com', 'evil.dev', 'x.com']));
  });
});
