import { defineConfig } from '@playwright/test';

/**
 * A recording session for the web's sample replays (docs/samples.md): the
 * desktop app, paired with an agent in Make changes, held open while the
 * agent works through `photo.mjs`. Not a test suite.
 */
export default defineConfig({
  testDir: '.',
  testMatch: 'session.spec.ts',
  workers: 1,
  reporter: 'list',
  outputDir: './out/playwright',
});
