// Bundles the main process and the preload script (TypeScript, with the
// workspace packages they use) into dist/. Electron and the updater stay
// outside: they are the app's own modules.
import { build } from 'esbuild';

const shared = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: 'linked',
  external: ['electron', 'electron-updater'],
  logLevel: 'warning',
};

await Promise.all([
  build({
    ...shared,
    entryPoints: ['electron/main.ts'],
    outfile: 'dist/main.cjs',
  }),
  build({
    ...shared,
    entryPoints: ['electron/preload.ts'],
    outfile: 'dist/preload.cjs',
  }),
]);
