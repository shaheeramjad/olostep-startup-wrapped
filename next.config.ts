import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Files read with fs at runtime must be traced into the serverless bundle.
  outputFileTracingIncludes: {
    '/api/og/[slug]': ['./assets/fonts/*.woff', './public/brand/olostep-wordmark.svg'],
  },
};

export default config;
