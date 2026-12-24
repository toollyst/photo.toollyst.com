// The probe on whatever GPU Chromium gives: node run.mjs <cases.json>
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const here = import.meta.dirname;
const root = join(here, '../../..');
const store = join(root, 'node_modules/.pnpm');
const name = readdirSync(store).find((each) => each.startsWith('esbuild@'));
const { buildSync } = createRequire(import.meta.url)(
  join(store, name, 'node_modules/esbuild'),
);
const bundle = join(tmpdir(), 'e19-probe.js');
buildSync({
  entryPoints: [join(here, 'entry.ts')],
  bundle: true,
  format: 'iife',
  outfile: bundle,
});
const { chromium } = createRequire(join(root, 'apps/web/package.json'))(
  '@playwright/test',
);
const server = http
  .createServer((_, reply) => {
    reply.setHeader('content-type', 'text/html');
    reply.end('<!doctype html><title>probe</title>');
  })
  .listen(0);
await new Promise((done) => server.once('listening', done));
const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    process.platform === 'darwin'
      ? '--use-angle=metal'
      : '--enable-unsafe-swiftshader',
  ],
});
const page = await browser.newPage();
page.on('console', (message) => console.log(message.text().slice(0, 2000)));
page.on('pageerror', (error) => console.log(`error: ${error.message}`));
await page.goto(`http://localhost:${server.address().port}/`);
for (const file of [
  bundle,
  ...['planes.js', 'tiles.js']
    .map((name) => join(here, name))
    .filter(existsSync),
])
  await page.addScriptTag({ content: readFileSync(file, 'utf8') });
await page.evaluate(
  (cases) => {
    globalThis.ARGS = cases;
  },
  JSON.parse(readFileSync(process.argv[2], 'utf8')),
);
console.log(await page.evaluate(readFileSync(join(here, 'page.js'), 'utf8')));
await browser.close();
server.close();
