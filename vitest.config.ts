import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./', import.meta.url)) } },
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/live/**'],
    env: { OLOSTEP_API_KEY: 'test-key' },
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['lib/**/*.ts'],
      // lib/theme is design data. lib/jobs/container.ts only wires real services into Next.js
      // (after() needs a request scope); the Playwright test in e2e/ exercises it end to end.
      exclude: ['lib/**/*.d.ts', 'lib/theme/tokens.ts', 'lib/jobs/container.ts'],
      reporter: ['text-summary', 'text', 'html'],
      thresholds: { lines: 80, functions: 80, statements: 80, branches: 75 },
    },
  },
});
