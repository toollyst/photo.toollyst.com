// `pnpm dev`: the Next dev server, and the app on it. Edits to the editor
// reload the window; edits to electron/ need a restart.
import { spawn } from 'node:child_process';

import { serveAssets } from '../../../scripts/assets-server.mjs';

const PORT = Number(process.env.PORT ?? 4380);
const url = `http://localhost:${PORT}`;

// Our images from the assets checkout when there is one, not the CDN.
const assets = await serveAssets();
const next = spawn('pnpm', ['exec', 'next', 'dev', '-p', String(PORT)], {
  stdio: 'inherit',
  env: assets
    ? { ...process.env, NEXT_PUBLIC_ASSETS_URL: assets }
    : process.env,
});

async function ready() {
  for (;;) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

await new Promise((resolve, reject) => {
  const bundle = spawn('node', ['scripts/build-electron.mjs'], {
    stdio: 'inherit',
  });
  bundle.on('exit', (code) => (code === 0 ? resolve() : reject(code)));
});
await ready();
const electron = spawn('pnpm', ['exec', 'electron', '.'], {
  stdio: 'inherit',
  env: { ...process.env, PHOTO_DESKTOP_DEV_URL: url },
});
electron.on('exit', () => next.kill());
process.on('SIGINT', () => {
  electron.kill();
  next.kill();
});
