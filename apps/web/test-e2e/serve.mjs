// Serves a static export for end-to-end tests: out/ (the test build), or
// the folder in OUT (out-site/, the site as it ships). No dependencies.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const folder = process.env.OUT ?? 'out';
const root = join(import.meta.dirname, '..', folder);
const port = Number(process.env.PORT ?? 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

// A photo's address is the studio's page, as
// vercel.json rewrites it: the studio opens what it names.
const STUDIO = /^(\/ko)?\/works\/[^/]+\/?$/;

function resolve(url) {
  const pathname = url.split('?')[0];
  const studio = STUDIO.exec(pathname);
  if (studio) return join(root, studio[1] ? 'ko.html' : 'index.html');
  const path = normalize(decodeURIComponent(pathname)).replace(
    /^(\.\.[/\\])+/,
    '',
  );
  for (const candidate of [path, `${path}.html`, join(path, 'index.html')]) {
    const file = join(root, candidate);
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

createServer((req, res) => {
  // Which folder this is, asked before the tests start (serves.ts).
  if (req.url === '/.serves') {
    res.writeHead(200, { 'content-type': TYPES['.txt'] });
    res.end(root);
    return;
  }
  const file = resolve(req.url ?? '/');
  if (!file) {
    res.writeHead(404, { 'content-type': TYPES['.html'] });
    createReadStream(join(root, '404.html')).pipe(res);
    return;
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
  });
  createReadStream(file).pipe(res);
}).listen(port, () =>
  console.log(`Serving ${folder}/ on http://localhost:${port}`),
);
