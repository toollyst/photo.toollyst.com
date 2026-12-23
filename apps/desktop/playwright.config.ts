import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests of the desktop app: Electron on the static build, as it
 * ships. Run `pnpm test:e2e` (it builds first).
 */
export default defineConfig({
  testDir: './test-e2e',
  fullyParallel: true,
  workers: process.env.CI ? 1 : 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Run again only for the recording of how it failed: a test that passes
  // the second time still fails the run.
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 60_000,
  // As the web's: only a retry is recorded (CI's), and by hand a failure is
  // run again with `--trace on`.
  use: { trace: 'on-first-retry' },
  projects: [
    // The app as a person uses it. On a machine with no GPU (CI's Linux) run
    // it with `PHOTO_DESKTOP_SOFTWARE_GPU=1`: the app starts on the software
    // one, where it would otherwise start itself again and leave Playwright
    // holding the first.
    { name: 'app', testIgnore: /gpu\.spec\.ts/ },
    // Which GPU the app starts on and when it starts again. Some of it is
    // true only where a GPU answers, so CI runs it on a Mac.
    { name: 'gpu', testMatch: /gpu\.spec\.ts/ },
  ],
});
