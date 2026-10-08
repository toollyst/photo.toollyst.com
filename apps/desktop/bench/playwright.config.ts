import { defineConfig } from '@playwright/test';

/**
 * The token benchmark (docs/bench/README.md): Claude Code, headless, does
 * representative tasks in the desktop app over MCP. Not a test suite: it
 * spends the person's Claude usage, so it runs only when asked
 * (`pnpm --filter @photo/desktop bench`).
 */
export default defineConfig({
  testDir: '.',
  testMatch: 'bench.spec.ts',
  // One at a time: the timings stay comparable, and so does the load.
  workers: 1,
  fullyParallel: false,
  // A launch or pairing that trips (rarely: an overlay over ⌘K) goes again.
  // Claude's run and the checker don't throw, so a task is never paid twice.
  retries: 1,
  reporter: 'list',
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  outputDir: './results/playwright',
  use: { trace: 'retain-on-failure' },
});
