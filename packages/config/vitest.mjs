import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/*
 * How every package's unit tests run (docs/build/items/R-15.md). Most files
 * are of pure functions and load the same thousand modules (the engine, the
 * document): the files of a worker share them, and what the modules were
 * turned into stays on the disk between runs. A file that changes that world
 * for those after it (puts something else in the place of a module, a
 * function or a global, sets the app's own state, or makes a layer's tool,
 * which is remembered), or says `@vitest-isolate` in a comment, has one of
 * its own.
 */

const OWN_WORLD =
  /\bvi\.(mock|doMock|resetModules|spyOn|stubGlobal)\(|\.setState\(|\bregisterPlatform\(|\blayerTool\(|@vitest-isolate\b/;

/** @param {import('vitest/node').InlineConfig} more What only this package's tests need. */
export function unitTests(more = {}) {
  const include = ['test/**/*.test.ts'];
  const files = globSync(include);
  const own = files.filter((file) =>
    OWN_WORLD.test(readFileSync(file, 'utf8')),
  );
  const shared = files.filter((file) => !own.includes(file));
  const config = {
    fsModuleCache: true,
    pool: 'threads',
    setupFiles: [fileURLToPath(new URL('./vitest-setup.mjs', import.meta.url))],
    ...more,
  };
  if (!own.length) return { test: { ...config, include, isolate: false } };
  return {
    test: {
      ...config,
      projects: [
        { name: 'shared', include: shared, isolate: false },
        { name: 'own', include: own, isolate: true },
      ]
        .filter((project) => project.include.length)
        .map((test) => ({ extends: true, test })),
    },
  };
}
