import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV !== 'production';

/**
 * Content Security Policy: nothing loads from another origin. Two allowances, both deliberate:
 * - script-src 'unsafe-inline': Next's bootstrap scripts are inline, and the landing page is
 *   prerendered (fast, cacheable), so a per-request nonce is not possible. No third-party scripts
 *   exist to protect against, and user input is never rendered as HTML.
 * - style-src 'unsafe-inline': the theme variables (app/layout.tsx) and React style attributes.
 * Dev mode also needs 'unsafe-eval' for React Refresh.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(dev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Files read with fs at runtime must be traced into the serverless bundle.
  outputFileTracingIncludes: {
    '/api/og/[slug]': ['./assets/fonts/*.woff', './public/brand/olostep-wordmark.svg'],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default config;
