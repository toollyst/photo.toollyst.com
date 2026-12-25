import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { connectHttp } from '@photo/director-mcp-http/testing';
import {
  FACE_RUNTIME_URLS,
  itemModels,
  keptFaceModel,
  standInRuntime,
} from '@photo/engine/testing';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  connectClaudeCode,
  expect,
  openPhotos,
  quit,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Models run in the engine's model worker, in the app as in a browser: the
 * app's content policy lets it start, and a model holding its thread for
 * seconds leaves the window running.
 */

test('the face model runs in its own worker, and the window never waits on it', async ({
  launch,
  dataFolder,
}) => {
  // The face model as a past download left it, so nothing downloads.
  const kept = join(dataFolder, 'files', ...keptFaceModel.path);
  mkdirSync(dirname(kept), { recursive: true });
  writeFileSync(kept, new Uint8Array(keptFaceModel.bytes));
  const { app, page } = await launch();
  // Its runtime holds its thread four seconds for each look.
  await app.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime([{ x: 0.5, y: 0.5, size: 0.3 }], 4000),
    }),
  );
  await openPhotos(page, [solidPhoto('face.png', 200, 200, [180, 140, 120])]);
  const { url, token } = await connectClaudeCode(page, 'Look only');
  const agent = await connectHttp(url, token);

  // A timer in the window, and the longest it went without running.
  await page.evaluate(() => {
    const watch = { last: performance.now(), most: 0, timer: 0 };
    watch.timer = window.setInterval(() => {
      const now = performance.now();
      watch.most = Math.max(watch.most, now - watch.last);
      watch.last = now;
    }, 20);
    (window as unknown as { __stall: typeof watch }).__stall = watch;
  });
  const scene = await agent.callTool('get_scene', { photoId: null });
  const stall = await page.evaluate(() => {
    const watch = (
      window as unknown as { __stall: { most: number; timer: number } }
    ).__stall;
    clearInterval(watch.timer);
    return watch.most;
  });
  expect(scene.isError).toBeFalsy();
  expect((scene.structuredContent as { faces: unknown[] }).faces).toHaveLength(
    1,
  );
  expect(stall).toBeLessThan(1500);
  await agent.close();
});

const [sky] = itemModels('sky');
const [skyFile] = sky.files;

/** ONNX Runtime Web stood in for: whatever it opens finds the top half of the photo a sky. */
const standInSky = (app: ElectronApplication) =>
  app
    .context()
    .route('https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
export const InferenceSession = {
  async create(model) {
    if (model.length !== ${skyFile.bytes}) throw new Error('not the sky model');
    return {
      inputNames: ['input.1'],
      outputNames: ['1959'],
      run: async (feeds) => {
        const [, , h, w] = feeds['input.1'].dims;
        const data = new Float32Array(w * h).fill(1, 0, (w * h) / 2);
        return { 1959: { data, dims: [1, 1, h, w] } };
      },
    };
  },
};`,
      }),
    );

/**
 * Presses a button of the window (or calls what is on it by that name) and
 * waits for the sky to be selected, all in the window: the longest it went
 * without turning to something else meanwhile, and each task there of more
 * than 50 ms (what a browser calls long). Nothing of the test's own runs
 * there, which a look from outside would.
 */
const heldWhile = (page: Page, press: { button: string } | { call: string }) =>
  page.evaluate(async (press) => {
    const long: number[] = [];
    const note = (entries: PerformanceEntryList) => {
      for (const { duration } of entries) long.push(duration);
    };
    const tasks = new PerformanceObserver((list) => note(list.getEntries()));
    tasks.observe({ type: 'longtask' });
    const channel = new MessageChannel();
    const next = () =>
      new Promise((resolve) => {
        channel.port1.onmessage = resolve;
        setTimeout(() => channel.port2.postMessage(null), 1);
      });
    const isOver = () =>
      [...document.querySelectorAll('[data-column] h2')].some(
        ({ textContent }) => textContent === 'Selection · Sky',
      );
    let most = 0;
    let last = performance.now();
    if ('button' in press) {
      document.querySelector<HTMLElement>(press.button)?.click();
    } else (window as unknown as Record<string, () => void>)[press.call]();
    // And what comes of it: its line, its thumbnail.
    for (let after = 0; after < 200; ) {
      await next();
      const now = performance.now();
      most = Math.max(most, now - last);
      last = now;
      if (isOver()) after++;
    }
    note(tasks.takeRecords());
    tasks.disconnect();
    return { most, long };
  }, press);

/*
 * The largest model by hand (the sky's, 176 MB of zeros here), from its
 * last bytes to the sky selected, and opened again by the next start: the
 * window holds none of it (docs/build/items/S-21.md). Reading or joining it
 * there took 300 ms. PHOTO_DESKTOP_SPEED=1 holds it to the plan's word, no
 * task of more than 50 ms, on a machine doing nothing else.
 */
test('a model’s file comes to its end, and is opened by another start, without holding the window', async ({
  launch,
}) => {
  const photo = solidPhoto('sky.png', 600, 400, [120, 160, 220]);
  const first = await launch();
  await standInSky(first.app);
  // The network, and the hash zeros can't have: the file comes when told.
  await first.page.evaluate(({ url, bytes, sha256 }) => {
    const real = window.fetch.bind(window);
    let come = () => {};
    const told = new Promise<void>((resolve) => {
      come = resolve;
    });
    (window as unknown as { __come: () => void }).__come = come;
    window.fetch = async (input, init) => {
      if (String(input instanceof Request ? input.url : input) !== url) {
        return real(input, init);
      }
      let sent = 0;
      return new Response(
        new ReadableStream<Uint8Array>(
          {
            async pull(controller) {
              // Its last 8 MB are what the test waits for.
              if (bytes - sent <= 8 * 1024 * 1024) await told;
              const piece = new Uint8Array(Math.min(1024 * 1024, bytes - sent));
              sent += piece.length;
              controller.enqueue(piece);
              if (sent === bytes) controller.close();
            },
          },
          { highWaterMark: 0 },
        ),
      );
    };
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(from: string | URL, options?: WorkerOptions) {
        super(from, options);
        this.addEventListener('message', ({ data }) => {
          const { joined } = (data ?? {}) as { joined?: { sha256: string } };
          if (joined) joined.sha256 = sha256;
        });
      }
    };
  }, skyFile);
  await openPhotos(first.page, [photo]);
  await first.page.keyboard.press('m');
  await first.page.locator('[data-find="sky"]').click();
  await first.page
    .locator('[data-models-card]')
    .getByRole('button', { name: 'Download' })
    .click();
  // All but its end has come.
  const bar = first.page.getByRole('progressbar', { name: 'Downloading' });
  await expect
    .poll(async () => Number(await bar.getAttribute('aria-valuenow')))
    .toBeGreaterThan(94);
  const end = await heldWhile(first.page, { call: '__come' });
  await quit(first.app);

  const next = await launch();
  await standInSky(next.app);
  await openPhotos(next.page, [photo]);
  await next.page.keyboard.press('m');
  await expect(next.page.locator('[data-find="sky"]')).toBeVisible();
  const open = await heldWhile(next.page, { button: '[data-find="sky"]' });
  for (const [when, { most, long }] of Object.entries({ end, open })) {
    console.log(`${when} ${most.toFixed(1)} ms, long: [${long.join(', ')}]`);
    expect(most, when).toBeLessThan(200);
    if (process.env.PHOTO_DESKTOP_SPEED === '1') expect(long, when).toEqual([]);
  }
});
