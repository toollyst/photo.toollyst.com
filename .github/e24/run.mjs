// Opens E-24's page (page.ts) and prints what each question answers, and
// what the plan's rules say of it: node .github/e24/run.mjs <small|first> [folder]
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { freemem, tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundled, root } from './engine.mjs';
import { jobs, verdicts } from './jobs.mjs';

const { chromium } = createRequire(`${root}apps/web/package.json`)(
  '@playwright/test',
);
const mac = process.platform === 'darwin';
const file = join(process.argv[3] ?? tmpdir(), 'e24.jsonl');
const js = bundled(`${root}.github/e24/page.ts`);
const server = createServer((request, answer) => {
  const code = request.url === '/page.js';
  answer.setHeader('content-type', code ? 'text/javascript' : 'text/html');
  answer.end(
    code ? js : '<!doctype html><script type=module src=/page.js></script>',
  );
});
await new Promise((ready) => server.listen(0, ready));

const said = (...command) =>
  execFileSync(command[0], command.slice(1), { encoding: 'utf8' });
/** The memory free and the swap in use (as `gpu-performance.spec.ts`'s `machineState`). */
function machine() {
  if (!mac)
    return { freeGB: Number((freemem() / 1e9).toFixed(1)), swapMB: null };
  const stat = said('vm_stat');
  const page = Number(/page size of (\d+) bytes/.exec(stat)?.[1] ?? 4096);
  const pages = (name) =>
    Number(new RegExp(`Pages ${name}:\\s+(\\d+)`).exec(stat)?.[1] ?? 0);
  const free =
    (pages('free') + pages('inactive') + pages('speculative')) * page;
  const swap = said('sysctl', '-n', 'vm.swapusage');
  return {
    freeGB: Number((free / 1e9).toFixed(1)),
    swapMB: Number(/used = ([\d.]+)M/.exec(swap)?.[1] ?? 0),
  };
}

const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    mac ? '--use-angle=metal' : '--enable-unsafe-swiftshader',
  ],
});
for (const [name, ...args] of jobs[process.argv[2] ?? 'first']) {
  const from = Date.now();
  // A page each: what one asked for is let go before the next.
  const page = await browser.newPage();
  page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('error:', e.message));
  try {
    await page.exposeFunction('machine', machine);
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForFunction(() => 'wholes' in globalThis);
    const value = await Promise.race([
      page.evaluate(([f, a]) => globalThis[f](...a), [name, args]),
      new Promise((_, no) =>
        setTimeout(() => no(new Error('over 10 minutes')), 600_000),
      ),
    ]);
    const line = JSON.stringify({ job: name, ...value });
    appendFileSync(file, `${line}\n`);
    console.log(line, `${Date.now() - from} ms`);
    for (const each of verdicts[name]?.(value) ?? []) console.log('  →', each);
  } catch (error) {
    const line = String(error.message).slice(0, 400);
    console.log(name, JSON.stringify(args), 'failed', line);
  }
  await page.close().catch(() => {});
}
await browser.close();
server.close();
process.exit();
