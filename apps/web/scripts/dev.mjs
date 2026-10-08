// `pnpm dev`: the Next dev server, with our images from the assets checkout
// next to the project when there is one (scripts/assets-server.mjs).
import { spawn } from 'node:child_process';

import { serveAssets } from '../../../scripts/assets-server.mjs';

const assets = await serveAssets();
const next = spawn('pnpm', ['exec', 'next', 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: assets
    ? { ...process.env, NEXT_PUBLIC_ASSETS_URL: assets }
    : process.env,
});
next.on('exit', (code) => process.exit(code ?? 0));
