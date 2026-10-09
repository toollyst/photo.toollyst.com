// Development only: serves the assets checkout (../assets) the way the CDN
// serves the published tag, so what is there (samples just made with
// `pnpm samples:make`) shows before `pnpm assets:publish`. The dev scripts
// pass its address as NEXT_PUBLIC_ASSETS_URL; builds never use it.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', 'assets');

const TYPES = {
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.toollyst': 'application/zip',
};

/** Starts the server on a free port; its address, or null without a checkout. */
export async function serveAssets() {
  if (!existsSync(ROOT)) return null;
  const server = createServer((request, response) => {
    const path = normalize(
      join(ROOT, decodeURIComponent(new URL(request.url, 'http://x').pathname)),
    );
    const found =
      path.startsWith(ROOT + sep) &&
      existsSync(path) &&
      statSync(path).isFile();
    response.writeHead(found ? 200 : 404, {
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
      'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
    });
    response.end(found ? readFileSync(path) : '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  console.log(`Assets from ../assets at ${url} (not the CDN)`);
  return url;
}
