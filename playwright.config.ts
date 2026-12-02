import { defineConfig, devices } from '@playwright/test';

/**
 * One end-to-end happy path, against the production build in demo mode (recorded runs: no network
 * calls to Olostep or the LLM, no credits). The phone project matches how most shared links are opened.
 */
const PORT = 3200;

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    // Locally every client shares one rate-limit key (no proxy header), so the per-IP limit is off
    // here; the limits have their own unit tests.
    env: { WRAPPED_DEMO: '1', NEXT_TELEMETRY_DISABLED: '1', WRAPPED_PER_IP_PER_HOUR: '0' },
  },
});
