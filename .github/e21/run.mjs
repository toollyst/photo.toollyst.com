// Bundles and opens E-21's page (page.ts) and prints what each question answers: node .github/e21/run.mjs <width>x<height> <row>…
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const { chromium } = createRequire(`${root}apps/web/package.json`)(
  '@playwright/test',
);
const store = `${root}node_modules/.pnpm/`;
const esbuild = readdirSync(store).find((name) => name.startsWith('esbuild@'));
const out = join(tmpdir(), `e21-${process.pid}.js`);
execFileSync(`${store}${esbuild}/node_modules/esbuild/bin/esbuild`, [
  `${root}.github/e21/page.ts`,
  '--bundle',
  '--format=esm',
  `--outfile=${out}`,
  '--log-level=error',
  '--loader:.wasm=dataurl',
]);
const js = readFileSync(out);
const server = createServer((request, answer) => {
  const code = request.url === '/page.js';
  answer.setHeader('content-type', code ? 'text/javascript' : 'text/html');
  answer.end(
    code ? js : '<!doctype html><script type=module src=/page.js></script>',
  );
});
await new Promise((ready) => server.listen(0, ready));
const mac = process.platform === 'darwin';
const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    mac ? '--use-angle=metal' : '--enable-unsafe-swiftshader',
  ],
});
const [size, ...names] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const jobs = names.map((name) => ['submits', name, width, height, 2]);
const said = async () => {
  const page = await browser.newPage();
  page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('error:', e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => 'info' in globalThis);
  return page;
};
for (const [name, ...args] of jobs) {
  const from = Date.now();
  // A page each: what one asked for is let go before the next.
  const page = await said();
  try {
    const value = await Promise.race([
      page.evaluate(([f, a]) => globalThis[f](...a), [name, args]),
      new Promise((_, no) =>
        setTimeout(() => no(new Error('over 5 minutes')), 300_000),
      ),
    ]);
    console.log(`${args[0]} ${value}\n  ${Date.now() - from} ms`);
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
process.exit(0);
