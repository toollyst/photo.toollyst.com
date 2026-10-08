import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  type BrowserContext,
  test as base,
  expect,
  type Locator,
  type Page,
} from '@playwright/test';

// The face model's kept landmarks, from the engine, to stand in for the model.
import { FACE_LANDMARKS } from '../../../packages/engine/src/layers/face/points';

/* ---------- test images, generated so no binary fixtures are checked in ---------- */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Buffer) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A solid-color PNG, with a white diagonal stripe unless `stripe` is off. */
export function makePng(
  width: number,
  height: number,
  { color = [220, 120, 60], stripe = true } = {},
) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolor
  // Rows start as a copy of the background, then only the stripe is painted,
  // so a photo of tens of megapixels is made in a moment.
  const stride = 1 + width * 3;
  const background = Buffer.alloc(stride);
  for (let x = 0; x < width; x++) background.set(color, 1 + x * 3);
  const pixels = Buffer.alloc(stride * height);
  const half = stripe ? Math.max(2, width / 20) : 0;
  for (let y = 0; y < height; y++) {
    background.copy(pixels, y * stride);
    const from = Math.max(0, Math.floor(y - half) + 1);
    const to = Math.min(width, Math.ceil(y + half));
    if (from < to)
      pixels.fill(255, y * stride + 1 + from * 3, y * stride + 1 + to * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export type TestFile = { name: string; mimeType: string; buffer: Buffer };

export const photo = (
  name = 'photo.png',
  width = 320,
  height = 200,
): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: makePng(width, height),
});

/** A PNG of one flat color, e.g. a logo to place on `photo()`. */
export const solidPhoto = (
  name: string,
  width: number,
  height: number,
  color: [number, number, number],
): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: makePng(width, height, { color, stripe: false }),
});

/**
 * A HEIC file header (an ISO box with the `heic` brand). Browsers under test
 * can't decode it, so tests serve a stand-in decoder with `stubHeicDecoder`.
 */
export const heicPhoto = (name = 'IMG_0001.HEIC'): TestFile => {
  const box = Buffer.alloc(32);
  box.writeUInt32BE(24, 0);
  box.write('ftypheic', 4, 'ascii');
  box.write('mif1heic', 16, 'ascii');
  return { name, mimeType: 'image/heic', buffer: box };
};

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
/**
 * The Google Fonts CDN, for text fonts: a family's CSS names one face, and
 * the face is a font file Playwright itself ships (any real font will do;
 * tests check that text asks for the family and still draws). Only the
 * editor's requests, one family each, are stood in for; the page's own
 * fonts (several families in one request) load as usual. Returns the
 * families asked for.
 */
export async function stubGoogleFonts(context: BrowserContext) {
  const asked: string[] = [];
  const folder = join(
    dirname(require.resolve('playwright-core/package.json')),
    'lib/vite/traceViewer',
  );
  const fontFile = readFileSync(
    join(
      folder,
      readdirSync(folder).find((name) => name.endsWith('.ttf')) ?? '',
    ),
  );
  await context.route('https://fonts.googleapis.com/css2?family=*', (route) => {
    const families = new URL(route.request().url()).searchParams.getAll(
      'family',
    );
    if (families.length !== 1) return route.fallback();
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
function standInOutlineFont(): Buffer {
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
}

/**
 * The files text outlines load from jsDelivr (Convert text to shapes, text
 * in an SVG download): opentype.js from node_modules at the pinned version,
 * and every Fontsource family's CSS naming one face, a font made in code.
 * Returns the CSS addresses asked for.
 */
export async function stubOutlineFonts(context: BrowserContext) {
  const asked: string[] = [];
  const opentype = readFileSync(
    join(
      dirname(require.resolve('opentype.js/package.json')),
      'dist/opentype.mjs',
    ),
  );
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

export async function stubCutoutModel(
  page: Page,
  { delay = 0, fail = false } = {},
) {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `
          export const env = { wasm: {} };
          export class Tensor {
            constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
          }
          export const InferenceSession = {
            async create() {
              return {
                inputNames: ['input'],
                outputNames: ['mask'],
                async run(feeds) {
                  const [, , h, w] = feeds.input.dims;
                  const data = new Float32Array(w * h);
                  for (let i = 0; i < data.length; i++) data[i] = i % w < w / 2 ? 1 : 0;
                  return { mask: { data } };
                },
              };
            },
          };`,
      }),
    );
  await page.context().route('https://huggingface.co/**', async (route) => {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fulfill(fail ? { status: 503, body: '' } : { body: 'model' });
  });
}

/**
 * The face model: a stand-in for MediaPipe Tasks Vision (jsDelivr) whose
 * landmarker finds the faces given, each centred at `x`, `y` (0–1) and
 * `size` wide, its kept points on an oval outline, eyes, lips and nose (the
 * rest of the 478 at its middle). The model file is put where the editor
 * keeps models (OPFS), as a past download left it, so nothing downloads; a
 * download would be counted in `downloads`. Call after the page is open.
 */
export async function stubFaceModel(
  page: Page,
  faces: { x: number; y: number; size: number }[],
) {
  const landmarks = faces.map(({ x, y, size }) => {
    const a = size / 2;
    const ring = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      count: number,
      start: number,
    ) =>
      Array.from({ length: count }, (_, i) => {
        const t = start + (i / count) * Math.PI * 2;
        return { x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry };
      });
    const kept = [
      ...ring(x, y, a, a * 1.3, 36, -Math.PI / 2),
      ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, Math.PI),
      ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, 0),
      ...ring(x, y + a * 0.65, a * 0.33, a * 0.1, 20, Math.PI),
      { x, y: y + a * 0.15 },
    ];
    const all = Array.from({ length: 478 }, () => ({ x, y, z: 0 }));
    FACE_LANDMARKS.forEach((index, i) => {
      all[index] = { ...kept[i], z: 0 };
    });
    return all;
  });
  await page
    .context()
    .route(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@*/**',
      (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: `
          const faces = ${JSON.stringify(landmarks)};
          export const FilesetResolver = { async forVisionTasks() { return {}; } };
          export const FaceLandmarker = {
            async createFromOptions(_fileset, options) {
              if (!options.baseOptions.modelAssetBuffer.length) throw new Error('no model');
              return { detect: () => ({ faceLandmarks: faces }) };
            },
          };`,
        }),
    );
  const downloads = { count: 0 };
  await page
    .context()
    .route('https://storage.googleapis.com/mediapipe-models/**', (route) => {
      downloads.count++;
      return route.fulfill({ status: 404, body: '' });
    });
  await page.evaluate(async () => {
    let folder = await navigator.storage.getDirectory();
    for (const name of [
      'models',
      'faces',
      'mediapipe-face-landmarker-f16-1',
      '64184e229b263107',
    ]) {
      folder = await folder.getDirectoryHandle(name, { create: true });
    }
    const file = await folder.getFileHandle('face_landmarker.task', {
      create: true,
    });
    const writable = await file.createWritable();
    await writable.write(new Uint8Array(3_758_596));
    await writable.close();
  });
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

export const textFile = (name = 'notes.txt'): TestFile => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from('not a photo'),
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

/**
 * Opening decodes in the render worker, so photos appear a moment after the
 * files arrive. Waits for them, as a person would, before the test goes on.
 */
async function waitForPhotos(
  page: Page,
  files: TestFile[],
  open: () => Promise<void>,
  { opens = openable(files) }: OpenOptions = {},
) {
  const { photosPanel, photoRows, canvas } = ui(page);
  // Phones show one view at a time; there the canvas shows the photo opened.
  const listed = await photosPanel.isVisible();
  const before = listed ? await photoRows.count() : 0;
  await open();
  if (!opens) return;
  const timeout = 15_000;
  if (listed) {
    await expect(photoRows).toHaveCount(before + opens, { timeout });
    return;
  }
  const literal = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = new RegExp(
    `^(${files.map((file) => literal(file.name)).join('|')}),`,
  );
  await expect(canvas.getByRole('img', { name: names }).first()).toBeVisible({
    timeout,
  });
}

/** Opens photos through the system file picker. */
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
        (trigger ?? page.getByRole('button', { name: 'Choose photo' })).click(),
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

/** Pastes files as if copied from another app. */
export async function pasteFiles(
  page: Page,
  files: TestFile[],
  options?: OpenOptions,
) {
  const paste = () =>
    page.evaluate((files: Serialized) => {
      const transfer = new DataTransfer();
      for (const file of files) {
        const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
        transfer.items.add(new File([bytes], file.name, { type: file.type }));
      }
      document.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, clipboardData: transfer }),
      );
    }, serialize(files));
  await waitForPhotos(page, files, paste, options);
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

export function ui(page: Page) {
  const photosPanel = page.getByRole('region', { name: 'Photos', exact: true });
  return {
    photosPanel,
    stepsPanel: page.getByRole('region', { name: 'Layers', exact: true }),
    toolsPanel: page.getByRole('region', { name: 'Tools', exact: true }),
    settingsPanel: page.getByRole('region', {
      name: 'Properties',
      exact: true,
    }),
    canvas: page.getByRole('region', { name: 'Canvas', exact: true }),
    photoRows: photosPanel.getByRole('listitem'),
    dropOverlay: page.getByText('Drop to open'),
    tabs: page.getByRole('tablist', { name: 'Open photos' }).getByRole('tab'),
    historyStatus: page
      .locator('footer')
      .getByRole('button', { name: /History/ }),
  };
}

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
    for (const panel of document.querySelectorAll('section[aria-label]')) {
      const box = panel.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const scrolled = (el: Element) => {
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
          out.push(
            `${panel.getAttribute('aria-label')} › <${el.tagName.toLowerCase()}> "${text}"`,
          );
        }
      }
    }
    return [...new Set(out)].slice(0, 10);
  });
  expect(offenders).toEqual([]);
}

/* ---------- fixtures ---------- */

export const test = base.extend<{
  consoleErrors: string[];
  /** Our images on the assets CDN, served as generated pictures. */
  cdnAssets: undefined;
  /** Google Fonts for text, stood in for; the families asked for. */
  googleFonts: string[];
  /** Fonts' files for text outlines, stood in for; the CSS addresses asked for. */
  outlineFonts: string[];
  /** Keep the guided tour's first-visit start; off so it never covers other tests. */
  firstVisit: boolean;
  tourSeen: undefined;
  /**
   * The view a test starts in. Most tests drive Pro's windows; `null` keeps
   * a real first visit, which opens Quick.
   */
  view: 'quick' | 'pro' | null;
  savedView: undefined;
}>({
  firstVisit: [false, { option: true }],
  view: ['pro', { option: true }],
  savedView: [
    async ({ context, view }, use) => {
      if (view) {
        // Only when nothing is saved, so a switch in the test survives a reload.
        await context.addInitScript((value) => {
          try {
            if (!localStorage.getItem('toollyst:view')) {
              localStorage.setItem('toollyst:view', value);
            }
          } catch {
            // about:blank has no storage.
          }
        }, view);
      }
      await use(undefined);
    },
    { auto: true },
  ],
  googleFonts: [
    async ({ context }, use) => {
      await use(await stubGoogleFonts(context));
    },
    { auto: true },
  ],
  outlineFonts: [
    async ({ context }, use) => {
      await use(await stubOutlineFonts(context));
    },
    { auto: true },
  ],
  cdnAssets: [
    async ({ context }, use) => {
      // Tests never fetch real CDN files: every image there is a stand-in.
      await context.route(
        'https://cdn.jsdelivr.net/gh/toollyst/assets@*/**',
        (route) =>
          route.fulfill({ contentType: 'image/png', body: makePng(240, 180) }),
      );
      await use(undefined);
    },
    { auto: true },
  ],
  tourSeen: [
    async ({ context, firstVisit }, use) => {
      if (!firstVisit) {
        await context.addInitScript(() => {
          try {
            localStorage.setItem('toollyst:tour', 'seen');
          } catch {
            // about:blank has no storage.
          }
        });
      }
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
          if (message.type() === 'error') errors.push(message.text());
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

export { expect };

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

/* ---------- layout stability ---------- */

/** Waits for transitions to end; endless ones like spinners are skipped. */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.race([
      Promise.all(finite.map((a) => a.finished.catch(() => undefined))),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
    await new Promise((resolve) => requestAnimationFrame(resolve));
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

/**
 * Canvas and export steps (crop, resize, format…) are the Output's, not
 * layers: selects the Output and gives its Properties, which list them.
 */
export async function outputSettings(page: Page) {
  const { stepsPanel, settingsPanel } = ui(page);
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  return settingsPanel;
}

/** RGB of the finished output at fractions of its width and height. */
export async function outputPixels(page: Page, points: [number, number][]) {
  const { canvas } = ui(page);
  await expect(canvas.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  const image = canvas.locator('img[alt$="Output"]').first();
  await expect(image).toBeVisible();
  return image.evaluate(async (img: HTMLImageElement, points) => {
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(bitmap, 0, 0);
    return points.map(([x, y]) => [
      ...context
        .getImageData(
          Math.floor(bitmap.width * x),
          Math.floor(bitmap.height * y),
          1,
          1,
        )
        .data.slice(0, 3),
    ]);
  }, points);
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

/** The bar and the preview that show while an agent's changes wait. */
export const proposal = (page: Page) => ({
  bar: page.getByRole('region', { name: 'Proposed changes' }),
  preview: page.getByRole('region', { name: 'Proposed photo' }),
  accept: page
    .getByRole('region', { name: 'Proposed changes' })
    .getByRole('button', { name: 'Accept' }),
  discard: page.getByRole('button', { name: 'Discard the proposed changes' }),
  look: page.getByRole('button', { name: 'Hold to see the photo as it is' }),
});

/** Every visible text on more than one line, outside prose. */
export async function wrappedLabels(page: Page) {
  return page.evaluate(() => {
    const PROSE =
      'p, dd, [data-slot="empty-description"], .ws-start-content :is(h1, h2, h3), [role="tooltip"], [data-slot="tooltip-content"]';
    const out: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (!text || !el || el.closest(PROSE)) continue;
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
