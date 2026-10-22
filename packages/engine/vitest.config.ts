import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Many tests here work real pixels (color profiles, filters over whole
    // pictures, faces): a second or two alone, many times that when turbo
    // runs every package's tests at once on a loaded machine.
    testTimeout: 30_000,
  },
});
