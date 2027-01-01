import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// The face model's kept landmarks, from the engine, to stand in for the model.
import {
  FACE_RUNTIME_URLS,
  type KeptFile,
  keptFaceModel,
  keptItem,
  type StandInFace,
  standInRuntime,
} from '@photo/engine/testing';
import {
  expect as asked,
  type BrowserContext,
  test as base,
  type Locator,
  type Page,
} from '@playwright/test';

/**
 * Playwright's `expect`, asking again sooner: `poll` looks after 0.1, 0.25,
 * 0.5 and then every second, so what was there already was waited for half a
 * second more, hundreds of times over.
 */
const SOON = [20, 50, 50, 100, 100, 100, 200];
export const expect: typeof asked = new Proxy(asked, {
  get(target, key, self) {
    if (key !== 'poll') return Reflect.get(target, key, self);
    return ((actual, options) =>
      target.poll(actual, {
        intervals: SOON,
        ...(typeof options === 'object' ? options : { message: options }),
      })) as typeof asked.poll;
  },
});

/**
 * Nothing is at work any more (`aria-busy`), told as soon as it is so: two
 * frames in a row, since what an edit just made starts is on the screen a
 * frame after the edit.
 */
export async function notBusy(
  page: Page,
  options: { timeout?: number } = {},
  selector = '[aria-busy="true"]',
) {
  await page.waitForFunction(
    ({ selector, calm }) => {
      calm.frames = document.querySelector(selector) ? 0 : calm.frames + 1;
      return calm.frames > 2;
    },
    await page.evaluateHandle(
      (selector) => ({ selector, calm: { frames: 0 } }),
      selector,
    ),
    { timeout: 5000, ...options },
  );
}

/** What a message about something done offers, pressed: its Undo. */
export const undoSaid = (page: Page) =>
  page
    .locator('[data-slot="toast-action"]')
    .filter({ hasText: /^(Undo|실행 취소)$/ })
    .last()
    .click();

export {
  clearPng,
  crc32,
  heicPhoto,
  keyShown,
  makePng,
  photo,
  pixelPng,
  solidPhoto,
  type TestFile,
} from '@photo/test-assets';

import { makePng, type TestFile } from '@photo/test-assets';

/**
 * Serves a stand-in for LibRaw (the RAW decoder the app loads from the CDN,
 * in a worker): every file "decodes" to a 4×2 linear picture, its left half
 * a gray at a quarter of the sensor's top, its right half a dim orange.
 */
export async function stubRawDecoder(page: Page) {
  const asked = { count: 0 };
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/libraw-wasm@*/**', (route) => {
      asked.count++;
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `export default async function create() {
  return {
    LibRaw: class {
      open() {}
      imageData() {
        const gray = [0.25, 0.25, 0.25];
        const orange = [0.2, 0.1, 0.02];
        const row = [gray, gray, orange, orange];
        const data = Uint16Array.from([...row, ...row].flat().map((v) => v * 65535));
        return { width: 4, height: 2, colors: 3, bits: 16, data };
      }
    },
  };
}`,
      });
    });
  return asked;
}

/**
 * Serves a stand-in for the HEIC decoder the app loads from the CDN: it
 * "decodes" every file to a 64×48 image, or fails when `fail` is set.
 */
export async function stubHeicDecoder(page: Page, { fail = false } = {}) {
  await page.route('https://cdn.jsdelivr.net/npm/heic-to@*/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function heicTo({ type, quality }) {
        if (${fail}) throw new Error('Could not decode');
        const canvas = new OffscreenCanvas(64, 48);
        const context = canvas.getContext('2d');
        context.fillStyle = '#3a6';
        context.fillRect(0, 0, 64, 48);
        return canvas.convertToBlob({ type, quality });
      }`,
    }),
  );
}

/**
 * Serves stand-ins for the background remover the render worker loads from
 * CDNs: a runtime whose "model" keeps the left half of the photo as the
 * subject. `delay` holds the model download back; `fail` makes it fail.
 */
/** Made the first time it is asked for, then kept for the worker's tests. */
function once<T>(make: () => T): () => T {
  let made: { value: T } | null = null;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

/** A font file Playwright itself ships. */
const shippedFont = once(() => {
  const folder = join(
    dirname(require.resolve('playwright-core/package.json')),
    'lib/vite/traceViewer',
  );
  return readFileSync(
    join(
      folder,
      readdirSync(folder).find((name) => name.endsWith('.ttf')) ?? '',
    ),
  );
});

/**
 * The Google Fonts CDN, for text fonts: a family's CSS names one face, and
 * the face is a font file Playwright itself ships (any real font will do;
 * tests check that text asks for the family and still draws). The page's
 * own fonts (several families in one request) load as usual, or not at all
 * without `pageFonts`. Returns the families asked for.
 */
async function stubGoogleFonts(context: BrowserContext, pageFonts: boolean) {
  const asked: string[] = [];
  const fontFile = shippedFont();
  await context.route('https://fonts.googleapis.com/css2?family=*', (route) => {
    const families = new URL(route.request().url()).searchParams.getAll(
      'family',
    );
    if (families.length !== 1) {
      return pageFonts
        ? route.fallback()
        : route.fulfill({ contentType: 'text/css', body: '' });
    }
    const family = families[0].split(':')[0];
    asked.push(family);
    return route.fulfill({
      contentType: 'text/css',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: `@font-face { font-family: '${family}'; font-style: normal; font-weight: 400; font-display: swap; src: url(https://fonts.gstatic.com/stub/face.ttf) format('truetype'); }`,
    });
  });
  await context.route('https://fonts.gstatic.com/stub/**', (route) =>
    route.fulfill({
      contentType: 'font/ttf',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: fontFile,
    }),
  );
  return asked;
}

/**
 * A font made in code for text outlines: every letter and digit a box on
 * the baseline, 600 units of a 1000-unit em wide. Its TrueType bytes.
 */
export const standInOutlineFont = once((): Buffer => {
  const { Font, Glyph, Path } = require('opentype.js');
  const box = (code: number) => {
    const path = new Path();
    path.moveTo(80, 0);
    path.lineTo(520, 0);
    path.lineTo(520, 700);
    path.lineTo(80, 700);
    path.close();
    return new Glyph({
      name: `u${code}`,
      unicode: code,
      advanceWidth: 600,
      path,
    });
  };
  const codes = [
    ...Array.from({ length: 26 }, (_, i) => 65 + i),
    ...Array.from({ length: 26 }, (_, i) => 97 + i),
    ...Array.from({ length: 10 }, (_, i) => 48 + i),
  ];
  const font = new Font({
    familyName: 'Stand In',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() }),
      new Glyph({
        name: 'space',
        unicode: 32,
        advanceWidth: 250,
        path: new Path(),
      }),
      ...codes.map(box),
    ],
  });
  return Buffer.from(font.toArrayBuffer());
});

/** opentype.js as jsDelivr serves it, at the pinned version. */
const opentypeModule = once(() =>
  readFileSync(
    join(
      dirname(require.resolve('opentype.js/package.json')),
      'dist/opentype.mjs',
    ),
  ),
);

/**
 * The files text outlines load from jsDelivr (Convert text to shapes, text
 * in an SVG download): opentype.js and HarfBuzz from node_modules at the pinned versions,
 * and every Fontsource family's CSS naming one face, a font made in code.
 * Returns the CSS addresses asked for.
 */
async function stubOutlineFonts(context: BrowserContext) {
  const asked: string[] = [];
  const opentype = opentypeModule();
  const font = standInOutlineFont();
  await context.route(
    'https://cdn.jsdelivr.net/npm/opentype.js@*/**',
    (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: opentype,
      }),
  );
  await context.route(
    'https://cdn.jsdelivr.net/npm/harfbuzzjs@*/**',
    (route) => {
      const name =
        new URL(route.request().url()).pathname.split('/').pop() ?? '';
      return route.fulfill({
        contentType: name.endsWith('.wasm')
          ? 'application/wasm'
          : 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: readFileSync(join(dirname(require.resolve('harfbuzzjs')), name)),
      });
    },
  );
  await context.route(
    'https://cdn.jsdelivr.net/npm/@fontsource/**',
    (route) => {
      const url = route.request().url();
      if (url.endsWith('.css')) {
        asked.push(url);
        return route.fulfill({
          contentType: 'text/css',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: `@font-face { font-family: 'Stand In'; src: url(./files/stand-in.woff) format('woff'); unicode-range: U+0000-00FF; }`,
        });
      }
      return route.fulfill({
        contentType: 'font/ttf',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: font,
      });
    },
  );
  return asked;
}

/**
 * Serves paper.js, which the editor loads from jsDelivr to combine shapes,
 * from node_modules at the same pinned version: its core wrapped as the ES
 * module jsDelivr's `+esm` build is (paper as the default export). Returns
 * how many times it was asked for.
 */
export async function stubPaper(page: Page) {
  const source = readFileSync(
    require.resolve('paper/dist/paper-core.js'),
    'utf8',
  );
  const asked = { count: 0 };
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/paper@*/**', (route) => {
      asked.count++;
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `const module = { exports: {} };\n${source}\nexport default module.exports;`,
      });
    });
  return asked;
}

/**
 * Serves mediabunny, which the media worker loads from jsDelivr to take
 * video and sound files apart, from node_modules at the same pinned
 * version. Returns how many times it was asked for.
 */
export async function stubMedia(page: Page) {
  const source = readFileSync(
    join(dirname(require.resolve('mediabunny')), 'mediabunny.min.mjs'),
    'utf8',
  );
  const asked = { count: 0 };
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/mediabunny@*/**', (route) => {
      asked.count++;
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: source,
      });
    });
  return asked;
}

/**
 * Serves ag-psd, which the editor loads from jsDelivr to read and write
 * Photoshop files, from node_modules at the same pinned version: its
 * browser bundle (with pako) wrapped as the ES module jsDelivr's `+esm`
 * build is. Returns how many times it was asked for.
 */
export async function stubAgPsd(page: Page) {
  const source = readFileSync(
    join(dirname(require.resolve('ag-psd/package.json')), 'dist/bundle.js'),
    'utf8',
  );
  const asked = { count: 0 };
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/ag-psd@*/**', (route) => {
      asked.count++;
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `const module = { exports: {} };\nconst exports = module.exports;\n${source}\nexport const { readPsd, writePsdUint8Array } = module.exports;\nexport default module.exports;`,
      });
    });
  return asked;
}

/**
 * Puts model files where the editor keeps models (OPFS), as a past download
 * left them, so nothing downloads: files of zeros the right size, written
 * as each page loads (before any photo is opened). Call before the page opens.
 */
async function keepModelFiles(page: Page, files: KeptFile[]) {
  await page.addInitScript(writeModelFiles, files);
  // A page already open never runs it, and would ask for the real files.
  if (page.url().startsWith('http'))
    await page.evaluate(writeModelFiles, files);
}

/** In the page: writes the files where past downloads leave them. */
async function writeModelFiles(files: KeptFile[]) {
  for (const { path, bytes, model } of files) {
    let folder = await navigator.storage.getDirectory();
    for (const name of path.slice(0, -1)) {
      folder = await folder.getDirectoryHandle(name, { create: true });
    }
    const file = await folder.getFileHandle(path[path.length - 1], {
      create: true,
    });
    // There since the page was last open: the app may be reading it.
    if ((await file.getFile()).size === bytes) continue;
    const writable = await file.createWritable();
    // Zeros without holding them: only the size is checked when read.
    await writable.truncate(bytes);
    // The model's id first, for the stand-in runtime (`standInOnnx`).
    await writable.write({
      type: 'write',
      position: 0,
      data: new TextEncoder().encode(model),
    });
    await writable.close();
  }
}

/**
 * A model's download arrives broken (not the file the catalog names): it
 * fails the check, as a dropped connection does, without the browser's own
 * console line for an HTTP error.
 */
const breakModelDownloads = (page: Page) =>
  page
    .context()
    .route('https://huggingface.co/**', (route) =>
      route.fulfill({ body: 'not the model' }),
    );

/** After `stubCutoutModel(page, { fail: true })`: the model can be had again, as when the network is back. */
export async function bringCutoutModel(page: Page) {
  await page.context().unroute('https://huggingface.co/**');
  await page.evaluate(writeModelFiles, keptItem('cutout'));
}

/** A model run a test hears of (`standInOnnx`). */
export type ModelRun = { model: string; means: number[] };

/** Where a held model run says it started and ended (`/started`, `/ended`). */
export const HELD_RUN = 'https://held-run.test';

/**
 * A stand-in for ONNX Runtime Web (jsDelivr) for the models it runs. The
 * subject models call the left half of the picture the subject; the remove
 * model fills the hole with the average color around it; the upscale models
 * draw each pixel as a block (nearest neighbour); the denoise model blurs
 * each tile, the deblur model sharpens it; the colorize model refuses a copy that isn't gray, and colors
 * the left half red (a 40, b 30) and the right half blue (a 20, b −60).
 * Like the real runtime, a session takes one run at a time.
 * `delay` holds the runtime back; `hold` makes each run hold its
 * thread that long, as a model on the CPU does, and tell when it starts and
 * ends (`HELD_RUN`). `ran` hears each run before it is worked out, and holds
 * it until it answers: its model, and the mean of its first input's planes.
 */
async function standInOnnx(
  page: Page,
  delay = 0,
  hold = 0,
  ran?: (run: ModelRun) => Promise<void> | void,
) {
  if (ran) {
    await page.context().route(`${HELD_RUN}/run**`, async (route) => {
      const { searchParams } = new URL(route.request().url());
      await ran({
        model: searchParams.get('model') ?? '',
        means: (searchParams.get('means') ?? '').split(',').map(Number),
      });
      await route
        .fulfill({
          status: 204,
          headers: { 'Access-Control-Allow-Origin': '*' },
        })
        // The page may be gone by now.
        .catch(() => undefined);
    });
  }
  if (hold) {
    await page.context().route(`${HELD_RUN}/**`, (route) =>
      route.fulfill({
        status: 204,
        headers: { 'Access-Control-Allow-Origin': '*' },
      }),
    );
  }
  await page
    .context()
    .route(
      'https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**',
      async (route) => {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        await route.fulfill({
          contentType: 'text/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          // Subject: large either way, so a sigmoid and a min–max both read
          // it as 1 and 0. Remove: 0–255, as the model gives.
          body: `
          export const env = { wasm: {} };
          export class Tensor {
            constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
          }
          const subject = (feeds) => {
            const [, , h, w] = feeds.input.dims;
            const data = new Float32Array(w * h);
            for (let i = 0; i < data.length; i++) data[i] = i % w < w / 2 ? 20 : -20;
            return { mask: { data, dims: [1, 1, h, w] } };
          };
          const remove = ({ image, mask }) => {
            const count = mask.data.length;
            const sum = [0, 0, 0];
            let seen = 0;
            for (let i = 0; i < count; i++) {
              if (mask.data[i]) continue;
              seen++;
              for (let c = 0; c < 3; c++) sum[c] += image.data[c * count + i];
            }
            const data = new Float32Array(3 * count);
            for (let c = 0; c < 3; c++) data.fill((sum[c] / (seen || 1)) * 255, c * count, (c + 1) * count);
            return { output: { data, dims: image.dims } };
          };
          // Upscale: nearest neighbour, the model's scale times larger.
          const larger = (scale) => ({ input }) => {
            const [, , h, w] = input.dims;
            const data = new Float32Array(3 * h * scale * w * scale);
            const plane = h * scale * w * scale;
            for (let c = 0; c < 3; c++)
              for (let y = 0; y < h * scale; y++)
                for (let x = 0; x < w * scale; x++)
                  data[c * plane + y * w * scale + x] =
                    input.data[c * h * w + Math.floor(y / scale) * w + Math.floor(x / scale)];
            return { output: { data, dims: [1, 3, h * scale, w * scale] } };
          };
          // Denoise: a 5 × 5 box blur of the tile, edges clamped, 0–1 as the model gives.
          const denoise = ({ input }) => {
            const [, , h, w] = input.dims;
            const count = w * h;
            const data = new Float32Array(3 * count);
            for (let c = 0; c < 3; c++) {
              const plane = input.data.subarray(c * count, (c + 1) * count);
              for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                  let sum = 0;
                  for (let dy = -2; dy <= 2; dy++) {
                    const row = Math.min(h - 1, Math.max(0, y + dy)) * w;
                    for (let dx = -2; dx <= 2; dx++) sum += plane[row + Math.min(w - 1, Math.max(0, x + dx))];
                  }
                  data[c * count + y * w + x] = sum / 25;
                }
              }
            }
            return { output: { data, dims: input.dims } };
          };
          // Deblur: what that blur takes away put on once more, so an edge is steeper.
          const deblur = ({ lq }) => {
            const { data } = denoise({ input: lq }).output;
            for (let i = 0; i < data.length; i++) data[i] = 2 * lq.data[i] - data[i];
            return { output: { data, dims: lq.dims } };
          };
          // Colorize: a and b of Lab, 512 × 512 as the model takes.
          const colorize = ({ input }) => {
            const [, , h, w] = input.dims;
            if (h !== 512 || w !== 512) throw new Error('not 512');
            const plane = w * h;
            for (let i = 0; i < plane; i++) {
              if (input.data[i] !== input.data[plane + i] || input.data[i] !== input.data[2 * plane + i]) {
                throw new Error('not gray');
              }
            }
            const data = new Float32Array(2 * plane);
            for (let i = 0; i < plane; i++) {
              const left = i % w < w / 2;
              data[i] = left ? 40 : 20;
              data[plane + i] = left ? 30 : -60;
            }
            return { output: { data, dims: [1, 2, h, w] } };
          };
          // Each model by its id, which keepModelFiles writes at the file's start.
          const MODELS = {
            'realesrgan-plus-x2-x4-f16-1#0': { inputNames: ['input'], outputNames: ['output'], run: larger(2) },
            'realesrgan-plus-x2-x4-f16-1#1': { inputNames: ['input'], outputNames: ['output'], run: larger(4) },
            'realesr-general-x4v3-1': { inputNames: ['input'], outputNames: ['output'], run: larger(4) },
            'birefnet-lite-1024-f16-1': { inputNames: ['input'], outputNames: ['mask'], run: subject },
            'u2netp-320-1': { inputNames: ['input'], outputNames: ['mask'], run: subject },
            'lama-512-f32-1': { inputNames: ['image', 'mask'], outputNames: ['output'], run: remove },
            'scunet-real-gan-1': { inputNames: ['input'], outputNames: ['output'], run: denoise },
            'nafnet-gopro-w64-i8-1': { inputNames: ['lq'], outputNames: ['output'], run: deblur },
            'ddcolor-tiny-512-f16-1': { inputNames: ['input'], outputNames: ['output'], run: colorize },
          };
          export const InferenceSession = {
            async create(model) {
              const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
              const found = MODELS[id];
              if (!found) throw new Error('no model');
              // As ONNX Runtime Web: one run at a time on a session (on
              // WebGPU a second never ends; here it is refused).
              let running = false;
              return {
                ...found,
                run: async (feeds) => {
                  if (running) throw new Error('Session already started');
                  running = true;
                  try {
                  // A real run takes a while (here a little), so runs overlap.
                  await new Promise((done) => setTimeout(done, 25));
                  if (${!!ran}) {
                    const [input] = Object.values(feeds);
                    const plane = input.dims.at(-1) * input.dims.at(-2);
                    const means = [0, 1, 2].map((c) => {
                      let sum = 0;
                      for (let i = c * plane; i < (c + 1) * plane; i++) sum += input.data[i];
                      return sum / plane;
                    });
                    await fetch('${HELD_RUN}/run?model=' + encodeURIComponent(id) + '&means=' + means).catch(() => {});
                  }
                  if (${hold}) {
                    // Waited for: a worker sends it only once its thread is free.
                    await fetch('${HELD_RUN}/started').catch(() => {});
                    const until = Date.now() + ${hold};
                    while (Date.now() < until) {}
                    fetch('${HELD_RUN}/ended').catch(() => {});
                  }
                  return found.run(feeds);
                  } finally {
                    running = false;
                  }
                },
              };
            },
          };`,
        });
      },
    );
}

/**
 * The subject model, kept on the device (both of the item's models, see
 * `keepModelFiles`), over the stand-in runtime. `fail` keeps nothing and
 * fails the download instead; `hold` makes each run hold its thread.
 */
export async function stubCutoutModel(
  page: Page,
  { delay = 0, fail = false, hold = 0 } = {},
) {
  await standInOnnx(page, delay, hold);
  if (fail) return breakModelDownloads(page);
  await keepModelFiles(page, keptItem('cutout'));
}

/** The remove model, kept on the device, over the stand-in runtime. */
export async function stubEraseModel(page: Page) {
  await standInOnnx(page);
  await keepModelFiles(page, keptItem('erase'));
}

/**
 * The upscale models (each device's own), kept on the device, over the
 * stand-in runtime: nearest neighbour, so an edge stays where it was.
 * `fail` keeps nothing and fails the download instead.
 */
export async function stubUpscaleModel(page: Page, { fail = false } = {}) {
  await standInOnnx(page);
  if (fail) await breakModelDownloads(page);
  else await keepModelFiles(page, keptItem('upscale'));
}

/** After `stubUpscaleModel(page, { fail: true })`: the model can be had again. */
export async function bringUpscaleModel(page: Page) {
  await page.context().unroute('https://huggingface.co/**');
  await page.evaluate(writeModelFiles, keptItem('upscale'));
}

/**
 * The colorize model, kept on the device, over the stand-in runtime. The
 * model's host answers nothing, counted in `downloads`.
 */
export async function stubColorizeModel(page: Page) {
  await standInOnnx(page);
  const downloads = { count: 0 };
  await page.context().route('https://huggingface.co/edgetools/**', (route) => {
    downloads.count++;
    return route.fulfill({ status: 404, body: '' });
  });
  await keepModelFiles(page, keptItem('colorize'));
  return { downloads };
}

/**
 * The denoise model, kept on the device, over the stand-in runtime: a box
 * blur of each tile. The model's host answers nothing, counted in
 * `downloads`, so a test can tell nothing was downloaded.
 */
export async function stubDenoiseModel(
  page: Page,
  {
    ran,
    also = [],
    kept = true,
  }: {
    /** Hears each tile (and other models' runs), and holds it until it answers. */
    ran?: (run: ModelRun) => Promise<void> | void;
    /** Other items' models kept beside it. */
    also?: string[];
    /** The noise model is on the device already; else it is to be downloaded (`standInDownloads`). */
    kept?: boolean;
  } = {},
) {
  await standInOnnx(page, 0, 0, ran);
  const downloads = { count: 0 };
  await page.context().route('https://huggingface.co/deepghs/**', (route) => {
    downloads.count++;
    return route.fulfill({ status: 404, body: '' });
  });
  const items = [...(kept ? ['denoise'] : []), ...also];
  await keepModelFiles(page, items.flatMap(keptItem));
  return { downloads };
}

/** The deblur model, kept on the device, over the stand-in runtime: each tile sharpened. */
export async function stubDeblurModel(
  page: Page,
  {
    ran,
    kept = true,
  }: {
    ran?: (run: ModelRun) => Promise<void> | void;
    /** It is on the device already; else it is to be downloaded (`standInDownloads`). */
    kept?: boolean;
  } = {},
) {
  await standInOnnx(page, 0, 0, ran);
  await keepModelFiles(page, kept ? keptItem('deblur') : []);
}

/**
 * Every model a layer runs through ONNX Runtime, kept on the device, over
 * the stand-in runtime. The models' host answers nothing: a model missing
 * here fails the test by its console error, whatever the network.
 */
export async function stubEveryModel(page: Page) {
  await standInOnnx(page);
  await page
    .context()
    .route('https://huggingface.co/**', (route) =>
      route.fulfill({ status: 404, body: '' }),
    );
  await keepModelFiles(
    page,
    ['cutout', 'erase', 'upscale', 'denoise', 'deblur', 'colorize'].flatMap(
      keptItem,
    ),
  );
}

/**
 * The face model: a stand-in for MediaPipe Tasks Vision (jsDelivr) whose
 * landmarker finds the faces given, each centred at `x`, `y` (0–1) and
 * `size` wide, its kept points on an oval outline, eyes, lips and nose (the
 * rest of the 478 at its middle). The model file is kept as a past download
 * left it (`keepModelFiles`), so nothing downloads; a download would be
 * counted in `downloads`. `hold` makes each look hold its thread that long,
 * as the model does. Call before the page opens.
 */
export async function stubFaceModel(
  page: Page,
  faces: StandInFace[],
  { hold = 0 } = {},
) {
  await page.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime(faces, hold),
    }),
  );
  const downloads = { count: 0 };
  await page
    .context()
    .route('https://storage.googleapis.com/mediapipe-models/**', (route) => {
      downloads.count++;
      return route.fulfill({ status: 404, body: '' });
    });
  await keepModelFiles(page, [keptFaceModel]);
  return { downloads };
}

/** An EXIF block (little-endian TIFF) with a camera, a date taken and GPS coordinates. */
function exifSegment(): Buffer {
  const tiff = Buffer.alloc(200);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  const entry = (
    at: number,
    tag: number,
    type: number,
    count: number,
    value: number,
  ) => {
    tiff.writeUInt16LE(tag, at);
    tiff.writeUInt16LE(type, at + 2);
    tiff.writeUInt32LE(count, at + 4);
    tiff.writeUInt32LE(value, at + 8);
  };
  // IFD0 at 8: make, model, Exif IFD, GPS IFD.
  tiff.writeUInt16LE(4, 8);
  entry(10, 0x010f, 2, 7, 120); // "Google"
  entry(22, 0x0110, 2, 12, 130); // "Pixel Test"
  entry(34, 0x8769, 4, 1, 60);
  entry(46, 0x8825, 4, 1, 80);
  // Exif IFD at 60: date taken.
  tiff.writeUInt16LE(1, 60);
  entry(62, 0x9003, 2, 20, 150);
  // GPS IFD at 80: latitude (the value itself doesn't matter here).
  tiff.writeUInt16LE(1, 80);
  entry(82, 0x0002, 5, 3, 172);
  tiff.write('Google\0', 120, 'ascii');
  tiff.write('Pixel Test\0', 130, 'ascii');
  tiff.write('2026:09:29 18:35:12\0', 150, 'ascii');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([header, body]);
}

/** A real JPEG, encoded by the browser, with camera, date and GPS metadata added. */
export async function jpegWithExif(
  page: Page,
  name = 'trip.jpg',
): Promise<TestFile> {
  const base64 = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(240, 160);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#4a7';
    context.fillRect(0, 0, 240, 160);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  const jpeg = Buffer.from(base64, 'base64');
  return {
    name,
    mimeType: 'image/jpeg',
    buffer: Buffer.concat([
      jpeg.subarray(0, 2),
      exifSegment(),
      jpeg.subarray(2),
    ]),
  };
}

/** A 2-point .cube LUT that turns every color into its opposite. */
export const INVERT_CUBE = [
  'TITLE "Invert"',
  '# corners, red fastest',
  'LUT_3D_SIZE 2',
  ...[0, 1].flatMap((b) =>
    [0, 1].flatMap((g) => [0, 1].map((r) => `${1 - r} ${1 - g} ${1 - b}`)),
  ),
].join('\n');

export const cubeFile = (
  name = 'invert.cube',
  text = INVERT_CUBE,
): TestFile => ({
  name,
  // Systems give .cube files no image type, often none at all.
  mimeType: '',
  buffer: Buffer.from(text),
});

export const LONG_NAME =
  'IMG20260929183512HDRFINALEDITVERSIONTHREEWITHOUTANYBREAKSATALLINTHENAMEOFTHISFILE.png';

/* ---------- actions ---------- */

/** Files the app opens as photos: images and HEIC by name. */
const openable = (files: TestFile[]) =>
  files.filter(
    (file) =>
      file.mimeType.startsWith('image/') || /\.hei[cf]$/i.test(file.name),
  ).length;

type OpenOptions = {
  /** How many photos should appear; defaults to every openable file. */
  opens?: number;
};

type TestWindow = { __photoE2E: { photosOpen(): number } };

/** How many photos are open. */
export async function openPhotoCount(page: Page) {
  await page.waitForFunction(() => '__photoE2E' in window);
  return page.evaluate(() =>
    (window as unknown as TestWindow).__photoE2E.photosOpen(),
  );
}

/**
 * Opening decodes in the render worker, so photos appear a moment after the
 * files arrive. Waits for them, and for the editor to show, as a person
 * would, before the test goes on.
 */
async function waitForPhotos(
  page: Page,
  files: TestFile[],
  open: () => Promise<void>,
  { opens = openable(files) }: OpenOptions = {},
) {
  const before = await openPhotoCount(page);
  await open();
  if (!opens) return;
  const timeout = 15_000;
  // Told in the frame they are there. A page that opened them elsewhere, or
  // more than were expected, never says so.
  await page.waitForFunction(
    (count) =>
      (window as unknown as TestWindow).__photoE2E?.photosOpen() === count,
    before + opens,
    { timeout },
  );
  await expect(ui(page).editor).toBeVisible({ timeout });
}

/** Opens photos through the system file picker (Home's Open a photo). */
export async function openWithPicker(
  page: Page,
  files: TestFile[],
  trigger?: Locator,
  options?: OpenOptions,
) {
  await waitForPhotos(
    page,
    files,
    async () => {
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        (trigger ?? ui(page).openPhoto).click(),
      ]);
      await chooser.setFiles(files);
    },
    options,
  );
}

const serialize = (files: TestFile[]) =>
  files.map((file) => ({
    name: file.name,
    type: file.mimeType,
    data: file.buffer.toString('base64'),
  }));

type Serialized = ReturnType<typeof serialize>;

/**
 * Simulates dragging files from the desktop over `target`. `end` decides how
 * the drag finishes: dropped on the target, left again, or cancelled (dragend).
 */
export async function dragFiles(
  target: Locator,
  files: TestFile[],
  end: 'drop' | 'leave' | 'cancel' | 'none' = 'drop',
  options?: OpenOptions,
) {
  const drag = () =>
    target.evaluate(
      (element, { files, end }: { files: Serialized; end: string }) => {
        const transfer = new DataTransfer();
        for (const file of files) {
          const bytes = Uint8Array.from(atob(file.data), (c) =>
            c.charCodeAt(0),
          );
          transfer.items.add(new File([bytes], file.name, { type: file.type }));
        }
        const fire = (type: string, on: EventTarget = element) =>
          on.dispatchEvent(
            new DragEvent(type, {
              bubbles: true,
              cancelable: true,
              dataTransfer: transfer,
            }),
          );
        fire('dragenter');
        fire('dragover');
        if (end === 'drop') fire('drop');
        if (end === 'leave') fire('dragleave');
        if (end === 'cancel') fire('dragend', window);
      },
      { files: serialize(files), end },
    );
  if (end === 'drop') await waitForPhotos(target.page(), files, drag, options);
  else await drag();
}

/** Pastes files as if copied from another app; waits for them to open. */
export async function pasteFiles(
  page: Page,
  files: TestFile[],
  options?: OpenOptions,
) {
  await waitForPhotos(page, files, () => pasteOnly(page, files), options);
}

/**
 * Pastes files and waits for nothing: the editor puts a pasted picture on
 * the photo rather than opening it.
 */
export async function pasteOnly(page: Page, files: TestFile[]) {
  await page.evaluate((files: Serialized) => {
    const transfer = new DataTransfer();
    for (const file of files) {
      const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
      transfer.items.add(new File([bytes], file.name, { type: file.type }));
    }
    document.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, clipboardData: transfer }),
    );
  }, serialize(files));
}

/** File names in a ZIP, read from its central directory. */
export function zipNames(zip: Buffer): string[] {
  const names: string[] = [];
  for (let i = zip.indexOf('PK\x01\x02', 0, 'latin1'); i >= 0; ) {
    const length = zip.readUInt16LE(i + 28);
    names.push(zip.subarray(i + 46, i + 46 + length).toString('utf8'));
    i = zip.indexOf('PK\x01\x02', i + 46 + length, 'latin1');
  }
  return names;
}

/* ---------- locators ---------- */

/**
 * The studio: Home while nothing is open, the editor once a photo is. Named
 * in English or Korean, so the Korean pages' tests find them too.
 */
export function ui(page: Page) {
  const home = page.getByRole('region', { name: /^(Home|홈)$/ });
  const editor = page.getByRole('region', { name: /^(Canvas|캔버스)$/ });
  const layers = editor.getByRole('navigation', { name: /^(Layers|레이어)$/ });
  const topBar = editor.locator('header').first();
  return {
    home,
    /** Home's two ways in that need no AI. */
    openPhoto: home.getByRole('button', { name: /^(Open a photo|사진 열기)/ }),
    newCanvas: home.getByRole('button', { name: /^(New canvas|새 캔버스)/ }),
    /** Home's Recent works. */
    recent: home.getByRole('list', { name: /^(Recent|최근)$/ }),
    editor,
    /** The editor's top bar: the studio's name, the photo's, Export. */
    topBar,
    /** The studio's name on the top bar: back Home. */
    homeButton: topBar.getByRole('button', { name: 'Toollyst Photo' }),
    /** The photo on the stage: things on it are picked and dropped there. */
    stage: editor.getByRole('region', { name: /^(Photo|사진)$/ }),
    layers,
    layerRows: layers.getByRole('listitem'),
    dock: editor.getByRole('toolbar', { name: /^(Tools|도구)$/ }),
    /** All of what is selected: on the right, under an upright tablet's photo, or a phone's sheet while it is up. */
    column: editor.locator('[data-column]:not([inert])'),
    /** The values of what is selected or the options in hand: in the column, or on a phone its sheet or row (not what is on its way out). */
    selectionBar: editor.locator('[data-bar]:not([inert] *)'),
    dropOverlay: page.getByText('Drop to open'),
  };
}

/** Lists the photo's own corrections one by one: they are one line, folded, until then. */
export const openOwn = (page: Page) =>
  ui(page)
    .layers.getByRole('button', { name: /^(Photo adjustments|사진 보정)/ })
    .first()
    .click();

/**
 * Fails when any element pokes out of its window or the page scrolls sideways.
 * A row that scrolls sideways on purpose (a strip of cards) may hold more
 * than fits; the row itself must fit.
 */
export async function expectNoHorizontalOverflow(page: Page) {
  const offenders = await page.evaluate(() => {
    const out: string[] = [];
    const viewport = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > viewport + 1) {
      out.push(`page is ${document.documentElement.scrollWidth}px wide`);
    }
    // Windows only: what floats inside one (the photo on the stage, the
    // bar beside a selection) may sit past the photo, inside the window.
    // A page's sections are windows too, named or not.
    const WINDOW =
      'section[aria-label], section[aria-labelledby], main > section';
    const windows = [...document.querySelectorAll(WINDOW)].filter(
      (panel) => !panel.parentElement?.closest(WINDOW),
    );
    for (const panel of windows) {
      const box = panel.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      // Inside a scroll container it can be scrolled to. A decoration made
      // to bleed past its band (`data-bleed`: a drifting tape, the wall's
      // tilted rows) is cut by a box that is checked itself.
      const scrolled = (el: Element) => {
        if (el.closest('[data-bleed]')) return true;
        for (
          let up = el.parentElement;
          up && up !== panel;
          up = up.parentElement
        ) {
          if (/auto|scroll/.test(getComputedStyle(up).overflowX)) return true;
        }
        return false;
      };
      for (const el of panel.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !el.textContent?.trim() || scrolled(el)) continue;
        if (r.right > box.right + 1 || r.left < box.left - 1) {
          const text = el.textContent.trim().slice(0, 30);
          // The window by its name: its label, its title's words, its id.
          const title = document.getElementById(
            panel.getAttribute('aria-labelledby') ?? '',
          );
          const name =
            panel.getAttribute('aria-label') ??
            title?.textContent?.trim().slice(0, 30) ??
            (panel.id || 'main > section');
          out.push(`${name} › <${el.tagName.toLowerCase()}> "${text}"`);
        }
      }
    }
    return [...new Set(out)].slice(0, 10);
  });
  expect(offenders).toEqual([]);
}

/**
 * Our own images on the CDN (the assets repository): the samples' pictures.
 * A small picture stands in for each; returns the paths asked for.
 */
async function stubAssets(context: BrowserContext) {
  const asked: string[] = [];
  const picture = makePng(48, 60);
  await context.route(
    'https://cdn.jsdelivr.net/gh/toollyst/assets@*/**',
    (route) => {
      asked.push(
        new URL(route.request().url()).pathname.replace(/^.*?@[^/]+\//, ''),
      );
      return route.fulfill({ contentType: 'image/png', body: picture });
    },
  );
  return asked;
}

/* ---------- fixtures ---------- */

export const test = base.extend<{
  /**
   * Whether the page's own fonts load from Google (a project's option): the
   * engine's tests look at no screen, and each would wait for them.
   */
  pageFonts: boolean;
  /**
   * The browser on a profile of its own on the disk, as a person's window,
   * new for each test and gone after it (`test.use({ diskProfile: true })`),
   * for tests that keep hundreds of megabytes: a private window holds its
   * files in memory, and only as many as the machine's memory allows (about
   * 400 MB on a 7 GB one).
   */
  diskProfile: boolean;
  consoleErrors: string[];
  /** Google Fonts for text, stood in for; the families asked for. */
  googleFonts: string[];
  /** Our images on the CDN, stood in for; the paths asked for. */
  assets: string[];
  /** Fonts' files for text outlines, stood in for; the CSS addresses asked for. */
  outlineFonts: string[];
  /** Pickers are the page's file input, whatever the browser has. */
  filePicker: undefined;
  /**
   * The browser's own "Leave site?" (the page's beforeunload) on a reload
   * or a page left, accepted as a person would; the addresses it came on.
   * Left to Playwright, it is dismissed, and the page then gets no file
   * chooser.
   */
  leavePrompts: string[];
}>({
  pageFonts: [true, { option: true }],
  diskProfile: [false, { option: true }],
  context: async ({ context, diskProfile, playwright }, use) => {
    if (!diskProfile) {
      await use(context);
      return;
    }
    const folder = mkdtempSync(join(tmpdir(), 'photo-profile-'));
    // The project's own options (its window, switches and address) come
    // from Playwright, as for the browser it opens itself.
    const kept = await playwright.chromium.launchPersistentContext(folder);
    try {
      await use(kept);
    } finally {
      await kept.close();
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    }
  },
  leavePrompts: [
    async ({ context }, use) => {
      const prompts: string[] = [];
      context.on('dialog', (dialog) => {
        if (dialog.type() !== 'beforeunload') {
          void dialog.dismiss();
          return;
        }
        prompts.push(dialog.page()?.url() ?? '');
        void dialog.accept();
      });
      await use(prompts);
    },
    { auto: true },
  ],
  googleFonts: [
    async ({ context, pageFonts }, use) => {
      await use(await stubGoogleFonts(context, pageFonts));
    },
    { auto: true },
  ],
  assets: [
    async ({ context }, use) => {
      await use(await stubAssets(context));
    },
    { auto: true },
  ],
  outlineFonts: [
    async ({ context }, use) => {
      await use(await stubOutlineFonts(context));
    },
    { auto: true },
  ],
  filePicker: [
    async ({ context }, use) => {
      // Picking goes through the page's file input, which Playwright's
      // `filechooser` answers (the File System Access picker it can't).
      await context.addInitScript(() => {
        delete (window as { showOpenFilePicker?: unknown }).showOpenFilePicker;
      });
      // Heard from the start: Playwright turns the event on while it is
      // listened to, and a key can open the picker before that is done.
      context.on('page', (tab) => tab.on('filechooser', () => {}));
      await use(undefined);
    },
    { auto: true },
  ],
  // Any console error fails the test.
  consoleErrors: [
    async ({ page, context }, use) => {
      const errors: string[] = [];
      // Every tab counts, including ones a test opens next to `page`.
      const watch = (tab: Page) => {
        tab.on('console', (message) => {
          if (message.type() !== 'error') return;
          // A retry's trace looks into the frames too, scripts or none.
          if (message.text().startsWith("Blocked script execution in 'about:"))
            return;
          // What failed to load is named only by the message's place.
          const { url } = message.location();
          const named = message.text().startsWith('Failed to load') && url;
          errors.push(named ? `${message.text()} (${url})` : message.text());
        });
        tab.on('pageerror', (error) => errors.push(error.message));
      };
      watch(page);
      context.on('page', watch);
      await use(errors);
      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Fails when any visible text is cut off: ellipsized, spilling out of its box,
 * or clipped by an ancestor that hides overflow. Scrollable areas are fine,
 * since their text can be scrolled to.
 */
export async function expectNoCutText(page: Page, where = '') {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    const union = (rects: DOMRect[]) => ({
      left: Math.min(...rects.map((r) => r.left)),
      right: Math.max(...rects.map((r) => r.right)),
    });
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (
        !text ||
        !el ||
        el.closest(
          'script, style, [aria-hidden="true"], [data-slot="tooltip-content"]',
        )
      )
        continue;
      if (!el.getClientRects().length) continue;
      // Screen-reader-only text is meant to be visually hidden.
      let hidden = false;
      for (let a: Element | null = el; a; a = a.parentElement) {
        const r = a.getBoundingClientRect();
        if (r.width <= 1 && r.height <= 1) hidden = true;
      }
      if (hidden) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      if (!rects.length) continue;
      const span = union(rects);
      let box: HTMLElement = el;
      while (
        getComputedStyle(box).display.startsWith('inline') &&
        getComputedStyle(box).display !== 'inline-block' &&
        getComputedStyle(box).display !== 'inline-flex' &&
        box.parentElement
      ) {
        box = box.parentElement;
      }
      const label = `"${text.slice(0, 40)}"`;
      const clamp = getComputedStyle(box).webkitLineClamp;
      if (
        clamp &&
        clamp !== 'none' &&
        box.scrollHeight > box.clientHeight + 1
      ) {
        out.push(`"${text.slice(0, 40)}" is clamped to ${clamp} lines`);
        continue;
      }
      if (
        getComputedStyle(box).textOverflow === 'ellipsis' &&
        box.scrollWidth > box.clientWidth + 1
      ) {
        out.push(`${label} is ellipsized`);
        continue;
      }
      const b = box.getBoundingClientRect();
      if (span.right > b.right + 1 || span.left < b.left - 1) {
        out.push(
          `${label} spills out of <${box.tagName.toLowerCase()}> by ${Math.round(Math.max(span.right - b.right, b.left - span.left))}px`,
        );
        continue;
      }
      for (
        let a = box.parentElement;
        a && a !== document.body;
        a = a.parentElement
      ) {
        const overflow = getComputedStyle(a).overflowX;
        // Inside a scroll container the text can be scrolled to.
        if (overflow === 'auto' || overflow === 'scroll') break;
        if (overflow !== 'hidden' && overflow !== 'clip') continue;
        const r = a.getBoundingClientRect();
        if (span.right > r.right + 1 || span.left < r.left - 1) {
          out.push(
            `${label} is clipped by <${a.tagName.toLowerCase()} class="${String(a.className).slice(0, 40)}">`,
          );
          break;
        }
      }
    }
    return [...new Set(out)];
  });
  expect.soft(problems, `cut-off text ${where}`).toEqual([]);
}

/**
 * Whether closing the tab now would ask first (the page's beforeunload): an
 * edit still to be written is one reason.
 */
export const closingAsks = (page: Page) =>
  page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

/**
 * New text in the middle of the photo, selected with nothing in hand: T,
 * Enter (a finger's T types at once), and out of it again. With a text
 * selected already, `another`: not that one typed in.
 */
export async function addText(page: Page, { another = false } = {}) {
  const field = page.locator('[data-typing-field]');
  if (another) await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await page.evaluate(() => new Promise(requestAnimationFrame));
  if (!(await field.count())) await page.keyboard.press('Enter');
  await expect(field).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
}

/* ---------- layout stability ---------- */

/** Waits for transitions to end; endless ones like spinners are skipped. */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(resolve));
    const until = performance.now() + 1000;
    // One that opens starts to move a frame or two after it is there: it is
    // still once nothing moved for a few.
    for (let still = 0; still < 3 && performance.now() < until; still++) {
      const finite = document
        .getAnimations()
        .filter(
          ({ effect, playState }) =>
            playState !== 'finished' &&
            effect?.getComputedTiming().iterations !== Infinity,
        );
      if (finite.length) {
        still = -1;
        await Promise.race([
          Promise.all(finite.map((a) => a.finished.catch(() => undefined))),
          new Promise((resolve) =>
            setTimeout(resolve, until - performance.now()),
          ),
        ]);
      }
      await frame();
    }
  });
}

type Boxes = Record<string, { box: number[]; label: string }>;

/**
 * Records the box of every element on the page, leaving out popups (they sit
 * in fixed layers of their own). `selector` limits it to some elements.
 */
export async function measureLayout(
  page: Page,
  selector = '*',
): Promise<Boxes> {
  return page.evaluate((selector) => {
    const w = window as unknown as {
      __ids?: WeakMap<Element, string>;
      __next?: number;
    };
    w.__ids ??= new WeakMap();
    w.__next ??= 0;
    const out: Record<string, { box: number[]; label: string }> = {};
    for (const el of document.body.querySelectorAll(selector)) {
      let fixed = false;
      for (
        let a: Element | null = el;
        a && a !== document.body;
        a = a.parentElement
      ) {
        if (getComputedStyle(a).position === 'fixed') {
          fixed = true;
          break;
        }
      }
      if (fixed) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      let id = w.__ids.get(el);
      if (!id) {
        id = String(w.__next++);
        w.__ids.set(el, id);
      }
      const name =
        el.getAttribute('aria-label') ??
        (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      out[id] = {
        box: [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 2) / 2),
        label: `<${el.tagName.toLowerCase()}> "${name}"`,
      };
    }
    return out;
  }, selector);
}

/** Lists the elements whose box changed; `sizeOnly` ignores moves. */
export function layoutChanges(before: Boxes, after: Boxes, sizeOnly = false) {
  const changes: string[] = [];
  for (const [id, { box, label }] of Object.entries(before)) {
    const next = after[id]?.box;
    if (!next) continue;
    const from = sizeOnly ? box.slice(2) : box;
    const to = sizeOnly ? next.slice(2) : next;
    if (from.some((n, i) => Math.abs(n - to[i]) > 0.5)) {
      changes.push(`${label} ${from.join(',')} → ${to.join(',')}`);
    }
  }
  return changes;
}

/* ---------- an agent ---------- */

type AgentMode = 'ask' | 'propose' | 'auto';

type AgentResult = {
  content: (
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mimeType: string }
  )[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

/**
 * Calls a tool of the window's Director as an agent would, through the MCP
 * client test builds put on the page (no model, no transport). `mode` is how
 * much the agent may do: `propose` drafts changes for the person to accept.
 */
export async function callTool(
  page: Page,
  name: string,
  args: Record<string, unknown> = {},
  mode: AgentMode = 'propose',
): Promise<AgentResult & { data: Record<string, unknown>; text: string }> {
  await page.waitForFunction(() => '__photoE2E' in window);
  const result = (await page.evaluate(
    ([name, args, mode]) =>
      (
        window as unknown as {
          __photoE2E: {
            callTool(n: string, a: unknown, m: string): Promise<unknown>;
          };
        }
      ).__photoE2E.callTool(name, args, mode),
    [name, args, mode] as const,
  )) as AgentResult;
  return {
    ...result,
    data: result.structuredContent ?? {},
    text: result.content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join(''),
  };
}

/** The photo as an agent's waiting changes would leave it, over the stage. */
export const proposedPhoto = (page: Page) =>
  page.getByRole('region', { name: 'Proposed photo' });

/** Every visible text on more than one line, outside prose. */
export async function wrappedLabels(page: Page) {
  return page.evaluate(() => {
    const PROSE =
      'p, dd, [data-slot="empty-description"], :is(article, [data-page-text]) :is(h1, h2, h3), [role="tooltip"], [data-slot="tooltip-content"]';
    const out: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (!text || !el || el.closest(PROSE)) continue;
      // Names people give (files, recipes) wrap anywhere, as they should.
      if (getComputedStyle(el).overflowWrap === 'anywhere') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1);
      const lines = new Set(rects.map((r) => Math.round(r.top)));
      if (lines.size > 1) {
        const where =
          el.closest('[aria-label]')?.getAttribute('aria-label') ?? '';
        out.push(`${where} › "${text.slice(0, 40)}" on ${lines.size} lines`);
      }
    }
    return [...new Set(out)];
  });
}
