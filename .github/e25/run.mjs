// Bundles the healing brush of two builds and asks E-25's questions of them
// in a page: node .github/e25/run.mjs <the engine's src before> [small|here|all]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const { chromium } = createRequire(`${root}apps/web/package.json`)(
  '@playwright/test',
);
const store = `${root}node_modules/.pnpm/`;
const esbuild = readdirSync(store).find((name) => name.startsWith('esbuild@'));
const out = mkdtempSync(join(tmpdir(), 'e25-'));
const now = `${root}packages/engine/src`;
const bundle = (entry, name, engine) => {
  const file = join(out, `${name}.js`);
  execFileSync(
    `${store}${esbuild}/node_modules/esbuild/bin/esbuild`,
    [
      `${root}.github/e25/${entry}`,
      '--bundle',
      '--format=iife',
      `--global-name=${name}`,
      `--alias:engine=${engine}`,
      `--outfile=${file}`,
      '--log-level=error',
    ],
    {
      env: { ...process.env, NODE_PATH: `${root}packages/engine/node_modules` },
    },
  );
  return readFileSync(file);
};
// What only the build after has is bundled with the rest of it: one device, one pool.
const files = {
  '/before.js': bundle('engine.ts', 'before', resolve(process.argv[2])),
  '/after.js': bundle('both.ts', 'after', now),
  '/page.js': readFileSync(`${root}.github/e25/page.js`),
};
const server = createServer((request, answer) => {
  const code = files[request.url];
  answer.setHeader('content-type', code ? 'text/javascript' : 'text/html');
  answer.end(
    code ??
      `<!doctype html><script src=/before.js></script><script src=/after.js></script><script>var parts = after</script><script src=/page.js></script>`,
  );
});
await new Promise((ready) => server.listen(0, ready));
const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    process.platform === 'darwin'
      ? '--use-angle=metal'
      : '--enable-unsafe-swiftshader',
  ],
});
const P = [2048, 1365];
const F = [6000, 4000];
const [SPOTS, LARGE, WIRE, FACE, COPIED] = [
  'heal 100 spots',
  'heal spot 20 %',
  'heal a wire',
  'heal a face',
  'heal copied',
];
const jobs = {
  parts: [
    ['split', SPOTS, ...P, 3],
    ['split', LARGE, ...P, 3],
  ],
  small: [
    ['info'],
    ...[SPOTS, LARGE, WIRE, FACE, COPIED].map((row) => [
      'same',
      row,
      600,
      400,
      true,
    ]),
    ['split', SPOTS, ...P, 1],
  ],
  here: [
    ['info'],
    ...[SPOTS, FACE, LARGE].map((row) => ['same', row, ...P, true]),
    ['same', SPOTS, ...F],
    ['same', LARGE, ...F],
    ['same', COPIED, ...F],
  ],
  all: [
    ['info'],
    ...[SPOTS, LARGE].map((row) => ['same', row, ...F]),
    ...[SPOTS, LARGE, FACE, COPIED].map((row) => ['same', row, ...P]),
    ...[FACE, COPIED].map((row) => ['same', row, ...F]),
    ...[SPOTS, LARGE].flatMap((row) => [
      ['split', row, ...F, 5],
      ['split', row, ...P, 5],
    ]),
  ],
}[process.argv[3] ?? 'all'];
for (const [name, ...args] of jobs) {
  const from = Date.now();
  // A page each: what one asked for is let go before the next.
  const page = await browser.newPage();
  page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('error:', e.message));
  try {
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForFunction(() => 'split' in globalThis);
    const value = await Promise.race([
      page.evaluate(([f, a]) => globalThis[f](...a), [name, args]),
      new Promise((_, no) =>
        setTimeout(() => no(new Error('over 5 minutes')), 300_000),
      ),
    ]);
    console.log(name, JSON.stringify(value), `${Date.now() - from} ms`);
  } catch (error) {
    console.log(
      name,
      JSON.stringify(args),
      'failed',
      String(error.message).slice(0, 400),
    );
  }
  await page.close().catch(() => {});
}
await browser.close();
server.close();
process.exit();
