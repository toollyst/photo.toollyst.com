// Bundles the main process and the preload script (TypeScript, with the
// workspace packages they use) into dist/. Electron and the updater stay
// outside: they are the app's own modules.
import { fileURLToPath } from 'node:url';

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
