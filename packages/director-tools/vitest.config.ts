import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // The tests here drive whole tool calls through a Director (schemas,
    // runs, edits): well under a second alone, many times that when turbo
    // runs every package's tests at once on a loaded machine.
    testTimeout: 30_000,
  },
});
