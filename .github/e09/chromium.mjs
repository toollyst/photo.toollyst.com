import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const { chromium } = createRequire(path.join(root, 'apps/web/package.json'))(
  '@playwright/test',
);

import { readFileSync } from 'node:fs';
import http from 'node:http';

const html = readFileSync(path.join(import.meta.dirname, 'probe.html'));
const server = http
  .createServer((_, r) => r.setHeader('content-type', 'text/html').end(html))
  .listen(4555);
const mac = process.platform === 'darwin';
for (const [name, more] of [
  ['sdr', []],
  ['says hdr', ['--force-color-profile=scrgb-linear']],
]) {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--enable-unsafe-webgpu',
      mac ? '--use-angle=metal' : '--enable-unsafe-swiftshader',
      ...more,
    ],
  });
  const page = await browser.newPage();
  page.on('console', (m) => console.log('  console', m.text()));
  await page.goto('http://localhost:4555/');
  const said = await Promise.race([
    page.evaluate(() => window.done).catch((error) => String(error)),
    new Promise((r) => setTimeout(() => r('timed out'), 90000)),
  ]);
  console.log(name, JSON.stringify(said, null, 1));
  await browser.close();
}
server.close();
