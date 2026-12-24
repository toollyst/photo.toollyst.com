// Bundles and opens E-22's page (page.ts) and prints what each question answers: node .github/e22/run.mjs [small]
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
const out = join(tmpdir(), `e22-${process.pid}.js`);
execFileSync(`${store}${esbuild}/node_modules/esbuild/bin/esbuild`, [
  `${root}.github/e22/page.ts`,
  '--bundle',
  '--format=esm',
  `--outfile=${out}`,
  '--log-level=error',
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
const small = process.argv[2] === 'small';
const P = [2048, 1365];
const F = [6000, 4000];
const E = 'ellipse revolve';
const S = 'star 50 revolve';
const jobs = small
  ? [
      ['info'],
      ['paged', E, 512, 341, 2048, true, 1],
      ['same', E, 512, 341, 2],
      ['same', S, 512, 341, 1],
    ]
  : [
      ['info'],
      ['same', E, ...P, 8],
      ['same', S, ...P, 8],
      ['today', E, ...P, 3],
      ['today', S, ...P, 3],
      ...[false, true].flatMap((cpu) => [
        ['paged', E, ...P, 4096, cpu, 3],
        ['paged', S, ...P, 4096, cpu, 3],
        ['paged', E, ...F, 4096, cpu, 3],
        ['paged', S, ...F, 4096, cpu, 3],
        ['whole', E, ...F, cpu],
        ['whole', S, ...F, cpu],
      ]),
      ['today', E, ...F, 2],
      ['today', S, ...F, 2],
      ['same', E, ...F, 6],
      ['same', S, ...F, 6],
      ['same', 'ellipse bevel twist', ...P, 8],
      ['same', 'leaf revolve', ...P, 8],
      ['paged', S, ...F, 8190, false, 2],
      ['paged', S, ...F, 8190, true, 2],
      ['paged', '1000 revolve', ...F, 4096, false, 2],
      ['paged', '1000 revolve', ...F, 4096, true, 2],
    ];
const said = async () => {
  const page = await browser.newPage();
  page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('error:', e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => 'same' in globalThis);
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
