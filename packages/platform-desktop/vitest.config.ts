import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // The generator's tests start and stop a stand-in server process: under
    // a second alone, longer when turbo runs every package's tests at once.
    testTimeout: 30_000,
  },
});
