// Bundles the main process and the preload script (TypeScript, with the
// workspace packages they use) into dist/. Electron and the updater stay
// outside: they are the app's own modules.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

import { signedBuild } from './signed.mjs';

const shared = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  // Kept for debugging the unpacked build; electron-builder leaves them out.
  sourcemap: 'linked',
  external: ['electron', 'electron-updater'],
  logLevel: 'warning',
};

// The updater runs only in a build electron-builder signs (RT-101).
const config = readFileSync(
  fileURLToPath(new URL('../electron-builder.yml', import.meta.url)),
  'utf8',
);
const main = {
  define: { __SIGNED_BUILD__: JSON.stringify(signedBuild(config)) },
};

await Promise.all([
  build({
    ...shared,
    ...main,
    entryPoints: ['electron/main.ts'],
    outfile: 'dist/main.cjs',
  }),
  build({
    ...shared,
    entryPoints: ['electron/preload.ts'],
    outfile: 'dist/preload.cjs',
  }),
  // Claude Desktop's extension runs this with its own Node (18 and up):
  // one CommonJS file, Node's modules only. Main puts it in the .mcpb.
  build({
    ...shared,
    entryPoints: [
      fileURLToPath(import.meta.resolve('@photo/director-mcp-claude/server')),
    ],
    outfile: 'dist/claude-extension.js',
    target: 'node18',
    sourcemap: false,
    external: [],
  }),
]);
