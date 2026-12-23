import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // The tests here are of pure functions, and loading the engine for each
    // file anew took over half their time: the files of a worker share it.
    isolate: false,
  },
});
