// Bundles and opens E-22's page (page.ts) and prints what each question answers: node .github/e22/run.mjs [small]
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const ROWS = [
  'ellipse revolved',
  'ellipse beveled, twisted',
  'leaf revolved',
  'star 50 revolved',
  'star 50 revolved, whole picture',
  'extruded, artwork on it',
];
const LAST = 'star 1000 revolved';
const jobs =
  process.argv[2] === 'grid'
    ? [
        ['info'],
        ['grid', LAST, ...F, 3],
        ['grid', LAST, ...P, 3],
        ...ROWS.slice(0, 5).flatMap((row) => [
          ['grid', row, ...F, 5],
          ['grid', row, ...P, 5],
        ]),
        ['held', ROWS[5], ...F, 3],
        ['held', ROWS[3], ...F, 3],
        ['held', LAST, ...F, 3],
        ...ROWS.map((row) => ['pageAlone', row, ...F]),
        ['pageAlone', LAST, ...F],
      ]
    : small
      ? [
          ['info'],
          ['pictures', ROWS[0], 512, 341],
          ['splits', ROWS[0], 512, 341, 2],
          ['splits', ROWS[3], 512, 341, 2],
          ['held', ROWS[3], 512, 341, 2],
          ['asksOf', '3D star 50 revolved', 512, 341, 2],
          ['patterned', 1024, 683],
        ]
      : [
          ['info'],
          ...ROWS.map((row) => ['held', row, ...F, 3]),
          ['held', LAST, ...F, 3],
          ['patterned', ...F],
          ...[
            '3D star 1000 revolved',
            '3D extruded, artwork on it',
            'symbols',
            '3D star 50 revolved',
          ].map((row) => ['asksOf', row, ...F, 3]),
          ...ROWS.map((row) => ['pictures', row, ...P]),
          ...ROWS.slice(0, 4).map((row) => ['splits', row, ...P, 8]),
          ...[ROWS[1], ROWS[2], ROWS[5], ROWS[4]].map((row) => [
            'before',
            row,
            ...F,
          ]),
          ['splits', ROWS[0], ...F, 6],
          ['splits', ROWS[3], ...F, 6],
        ];
const said = async () => {
  const page = await browser.newPage();
  page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('error:', e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => 'splits' in globalThis);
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
    // The pictures as files, alone and on pages, side by side by name.
    const files = value.png ?? [];
    delete value.png;
    files.forEach((png, i) => {
      const file = `${value.name.replace(/[^a-z0-9]+/g, '-')}-${['alone', 'pages'][i]}.png`;
      writeFileSync(
        join(process.argv[3] ?? tmpdir(), file),
        Buffer.from(png, 'base64'),
      );
    });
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
