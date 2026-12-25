// AI noise reduction with its real model in the app on a Mac's GPU
// (docs/build/items/S-14.md): how long a tile takes, whether the time it
// first says is left holds, and how often exposure is drawn while it runs
// beside how often without it. After the test build:
//   node .github/s14/run.mjs [3000x2000] [the model's file on this disk]
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const root = new URL('../../', import.meta.url).pathname;
const { chromium } = createRequire(`${root}apps/web/package.json`)(
  '@playwright/test',
);
const PORT = 4931;
const [size = '3000x2000', file] = process.argv.slice(2);
const [WIDTH, HEIGHT] = size.split('x').map(Number);
const served = spawn('node', [`${root}apps/web/test-e2e/serve.mjs`], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'inherit',
});
await new Promise((ready) => setTimeout(ready, 1500));

const mac = process.platform === 'darwin';
const browser = await chromium.launch({
  // Elsewhere the model runs on the CPU, to try this script.
  args: mac ? ['--enable-unsafe-webgpu', '--use-angle=metal'] : [],
});
const say = (...words) =>
  console.log(
    ...words.map((w) => (typeof w === 'string' ? w : JSON.stringify(w))),
  );

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.on('crash', () => say('page: crashed'));
  browser.on('disconnected', () => say('browser: gone'));
  page.on('console', (m) => {
    if (m.type() === 'error') say('page:', m.text().slice(0, 300));
  });
  if (file) {
    const near = createServer((_, answer) => {
      answer.setHeader('access-control-allow-origin', '*');
      createReadStream(file).pipe(answer);
    }).listen(PORT + 1);
    near.unref();
    await page.addInitScript(
      (url) => {
        const far = window.fetch.bind(window);
        window.fetch = (what, how) =>
          far(String(what?.url ?? what).endsWith('.onnx') ? url : what, how);
      },
      `http://localhost:${PORT + 1}/`,
    );
  }
  await page.addInitScript(() => {
    // A plain chooser, which a script can answer.
    Reflect.deleteProperty(window, 'showOpenFilePicker');
    // Each picture new to the stage, when it is drawn there.
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const seen = new WeakSet();
    window.__drawn = [];
    window.__long = [];
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      const stage =
        this.canvas instanceof HTMLCanvasElement &&
        this.canvas.closest('[data-stage]');
      if (stage && !seen.has(args[0])) {
        seen.add(args[0]);
        window.__drawn.push(performance.now());
      }
      return draw.apply(this, args);
    };
    new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries())
        window.__long.push(duration);
    }).observe({ type: 'longtask' });
  });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => '__photoE2E' in window);
  say(
    'gpu',
    await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter();
      return adapter
        ? `${adapter.info?.vendor} ${adapter.info?.architecture} f16 ${adapter.features.has('shader-f16')} software ${!!adapter.info?.isFallbackAdapter}`
        : null;
    }),
  );

  // A photo with noise in it: soft shapes under grains of every pixel.
  const png = await page.evaluate(
    async ([width, height]) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      const sky = context.createLinearGradient(0, 0, width, height);
      sky.addColorStop(0, '#31404f');
      sky.addColorStop(0.5, '#8a6a52');
      sky.addColorStop(1, '#2b3a2e');
      context.fillStyle = sky;
      context.fillRect(0, 0, width, height);
      for (let i = 0; i < 60; i++) {
        context.fillStyle = `hsl(${(i * 47) % 360} 35% ${20 + ((i * 13) % 50)}%)`;
        context.beginPath();
        context.arc(
          (i * 397) % width,
          (i * 251) % height,
          40 + ((i * 31) % 160),
          0,
          7,
        );
        context.fill();
      }
      const pixels = context.getImageData(0, 0, width, height);
      let seed = 7;
      const next = () => {
        seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      for (let i = 0; i < pixels.data.length; i++) {
        if (i % 4 < 3) pixels.data[i] += (next() + next() + next() - 1.5) * 34;
      }
      context.putImageData(pixels, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let at = 0; at < bytes.length; at += 0x8000) {
        text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
      }
      return btoa(text);
    },
    [WIDTH, HEIGHT],
  );
  const editor = page.locator('[data-stage]').first();
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('button', { name: /^Open a photo/ })
    .last()
    .click();
  await (await chooser).setFiles({
    name: 'noise.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await editor.waitFor();
  const idle = () =>
    page.waitForFunction(
      () => !document.querySelector('[aria-busy="true"]'),
      null,
      { timeout: 40 * 60_000, polling: 100 },
    );
  await idle();
  const call = (name, args) =>
    page.evaluate(
      ([name, args]) => window.__photoE2E.callTool(name, args, 'auto'),
      [name, args],
    );
  const photoId = page.url().split('/').at(-1);
  await call('add_layer', {
    photoId,
    toolId: 'layer:adjust',
    values: { exposure: 1 },
    layerId: null,
  });
  await call('select', { photoId, id: 'source', same: null });
  await idle();

  /** Drags exposure to and fro for `ms`: how long between the pictures that come. */
  const drag = async (ms) => {
    const slider = page.getByRole('group', { name: 'Exposure', exact: true });
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.evaluate(() => {
      window.__drawn.length = 0;
      window.__long.length = 0;
    });
    await page.mouse.down();
    const until = Date.now() + ms;
    for (let i = 0; Date.now() < until; i++) {
      await page.mouse.move(
        box.x + box.width * (0.5 + 0.2 * Math.sin(i / 10)),
        y,
      );
      await page.waitForTimeout(12);
    }
    const [drawn, long] = await page.evaluate(() => [
      [...window.__drawn],
      [...window.__long],
    ]);
    await page.mouse.up();
    const gaps = drawn
      .slice(1)
      .map((at, i) => at - drawn[i])
      .filter((gap) => gap > 1)
      .sort((a, b) => a - b);
    const at = (share) =>
      Math.round(gaps[Math.floor((gaps.length - 1) * share)]);
    return {
      pictures: drawn.length,
      p50: at(0.5),
      p95: at(0.95),
      most: at(1),
      longTasks: long.length,
      longest: Math.round(Math.max(0, ...long)),
    };
  };
  await drag(3000);
  await idle();
  const DRAG = 12_000;
  say('exposure without the model', await drag(DRAG));
  await idle();
  say('again', await drag(DRAG));
  await idle();

  // Its switch, its model got from where the app gets it.
  const column = page.getByRole('region', { name: 'Light and color' });
  await column
    .getByRole('button', { name: /^Noise/ })
    .first()
    .click();
  const from = Date.now();
  await column.getByRole('switch', { name: 'AI noise reduction' }).click();
  await column.getByRole('button', { name: 'Download' }).click();

  const progress = () =>
    page.evaluate((id) => window.__photoE2E.photoProgress(id), photoId);
  const steps = [];
  let told = null;
  /** Follows how far it is until `count` tiles are done (all of them, when not said). */
  const follow = async (count = Number.POSITIVE_INFINITY) => {
    for (;;) {
      const now = await progress();
      if (!now && steps.length) return;
      if (now && now.done !== steps.at(-1)?.done) {
        const at = Date.now();
        steps.push({ done: now.done, total: now.total, at, left: now.left });
        if (now.left !== undefined && !told) told = { at, ...now };
        if (now.done >= count) return;
      }
      await page.waitForTimeout(50);
    }
  };
  await follow(4);
  say(
    'from the switch to its fourth tile, the download with it',
    `${((Date.now() - from) / 1000).toFixed(1)} s`,
  );
  // Exposure while it works.
  const busy = [];
  const before = steps.at(-1).done;
  busy.push(await drag(DRAG));
  await follow(before + 1);
  say(
    'exposure while the model runs',
    busy[0],
    'tiles done by then',
    steps.at(-1).done,
  );
  busy.push(await drag(DRAG));
  say('again', busy[1]);
  await follow();
  const end = Date.now();
  await idle();
  const first = steps.find(({ done }) => done > 0);
  const count = steps.at(-1).total;
  say(
    'tiles',
    count,
    'a tile',
    `${((end - first.at) / 1000 / (count - first.done)).toFixed(2)} s`,
  );
  say(
    'steps',
    steps.map(({ done, at, left }) => [
      done,
      Math.round((at - first.at) / 100) / 10,
      left === undefined ? null : Math.round(left),
    ]),
  );
  if (told) {
    say(
      'first told',
      `${Math.round(told.left)} s left at ${told.done} of ${told.total}`,
      'it took',
      `${((end - told.at) / 1000).toFixed(1)} s`,
    );
  }
} finally {
  await browser.close();
  served.kill();
}
