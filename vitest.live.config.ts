import { defineConfig } from 'vitest/config';

/** Live API tests only (tests/live). They spend credits: see .github/workflows/live.yml. */
export default defineConfig({
  test: { include: ['tests/live/**/*.test.ts'], testTimeout: 120_000 },
});
