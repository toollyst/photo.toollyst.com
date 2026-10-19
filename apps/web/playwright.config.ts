import { defineConfig, devices } from '@playwright/test';

// Override when another checkout is already serving on the default port.
const PORT = Number(process.env.E2E_PORT ?? 4173);

/**
 * End-to-end tests run against the static export, like production.
 * Run `pnpm test:e2e` (it builds first).
 */
export default defineConfig({
  testDir: './test-e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // The engine as an agent drives it: no screen element, so a change
      // to the screens alone doesn't need these (`pnpm test:e2e:screens`).
      name: 'engine',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
      testMatch: /engine\/.*\.spec\.ts/,
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
      testIgnore: [/engine\//, /(mobile|tablet)\.spec\.ts/],
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], browserName: 'chromium' },
      testMatch: /mobile\.spec\.ts/,
    },
    {
      // A tablet held upright (the design's 820 × 1180), touch only.
      name: 'tablet',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 820, height: 1180 },
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
      },
      testMatch: /tablet\.spec\.ts/,
    },
  ],
  webServer: {
    command: 'node test-e2e/serve.mjs',
    port: PORT,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT) },
  },
});
