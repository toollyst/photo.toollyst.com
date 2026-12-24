import { decodeTiffFloat } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import {
  expect,
  onSoftwareAdapter,
  pixelPng,
  type TestFile,
  test,
} from '../fixtures';
import {
  addLayer,
  call,
  exported,
  openImage,
  photoOf,
  setValues,
  start,
  undo,
} from './agent';

/*
 * "HDR (keeps the light)" (E-09), as an agent merges it: light known
 * beforehand, shot at −2, 0 and +2 stops, read back from a 32-bit file at
 * the reference's exposure. Finished pictures (PNG, a JPEG with a camera's
 * tone curve) and camera RAWs, which a stand-in for LibRaw decodes into
 * the light each file says, through the app's own way of opening them.
 */

// The shots past the budget go to the scratch.
test.use({ diskProfile: true });

const WIDTH = 288;
const HEIGHT = 96;

/** Light rising across from 1/64 of white to `most`, a tint a third of the height. */
const TINTS = [
  [1, 1, 1],
  [1, 0.8, 0.6],
  [0.7, 0.9, 1],
];
const lightAt =
  (most: number) =>
  (x: number, y: number): number[] => {
    const light = 2 ** (-6 + ((6 + Math.log2(most)) * x) / (WIDTH - 1));
    return TINTS[Math.floor((y * 3) / HEIGHT)].map((t) => light * t);
  };

const encoded = (l: number) =>
  l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
const linear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

type Light = (x: number, y: number) => number[];

/** The scene as a finished 8-bit picture, `stops` brighter, through `curve`. */
const shot = (
  light: Light,
  stops: number,
  curve = (v: number) => v,
): TestFile => ({
  name: `shot ${stops}.png`,
  mimeType: 'image/png',
  buffer: pixelPng(WIDTH, HEIGHT, (x, y) => {
    const [r, g, b] = light(x, y).map((l) =>
      Math.round(255 * curve(encoded(Math.min(1, l * 2 ** stops)))),
    );
    return [r, g, b];
  }),
});

/**
 * LibRaw from the CDN stood in for: a RAW file here is the numbers of its
 * shot, and decodes to the scene's light at them, clipped where the
 * sensor is, its first pixels eight times white.
 */
async function standInLibRaw(page: Page) {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/libraw-wasm@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `export default async function create() {
  return {
    LibRaw: class {
      open(bytes) { this.shot = JSON.parse(new TextDecoder().decode(bytes)); }
      imageData() {
        const { stops, by, most } = this.shot;
        const width = ${WIDTH}, height = ${HEIGHT};
        const tints = ${JSON.stringify(TINTS)};
        const data = new Uint16Array(width * height * 3);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const spark = x < 4 && y < 4;
          const light = spark ? 8 : 2 ** (-6 + (6 + Math.log2(most)) * x / (width - 1));
          const tint = tints[Math.floor(y * 3 / height)];
          for (let c = 0; c < 3; c++) {
            data[(y * width + x) * 3 + c] = Math.round(65535 * Math.min(1, light * tint[c] * 2 ** stops * by[c]));
          }
        }
        return { width, height, colors: 3, bits: 16, data };
      }
    },
  };
}`,
      }),
    );
}

const rawFile = (stops: number, most: number, by = [1, 1, 1]): TestFile => ({
  name: `shot ${stops}.arw`,
  mimeType: 'image/x-raw',
  buffer: Buffer.from(JSON.stringify({ stops, by, most })),
});

/** The photo's light, RGBA row by row, from a 32-bit TIFF of it. */
async function lightOf(page: Page, photoId: string) {
  const { stepId } = await addLayer(
    page,
    'layer:encode',
    { format: 'image/tiff', depth: 32 },
    null,
    photoId,
  );
  const { bytes } = await exported(page, { photoId });
  await call(page, 'remove', { photoId, id: stepId });
  const picture = await decodeTiffFloat(new Uint8Array(bytes));
  expect([picture.width, picture.height]).toEqual([WIDTH, HEIGHT]);
  return picture.linear ? picture.data : picture.data.map(linear);
}

/** Opens `files` (the first the reference) and merges their light onto the first. */
async function merged(page: Page, files: TestFile[], align = false) {
  const [photo, ...others] = await openAll(page, files);
  const { stepId } = await addLayer(
    page,
    'layer:stack',
    { photos: others, mode: 'light', align },
    null,
    photo,
  );
  return { photo, others, stepId: stepId as string };
}

async function openAll(page: Page, files: TestFile[]) {
  const ids: string[] = [];
  for (const file of files) ids.push(await openImage(page, file));
  return ids;
}

type Pixels = ArrayLike<number>;
const rgb = (data: Pixels, x: number, y: number) =>
  [0, 1, 2].map((c) => data[(y * WIDTH + x) * 4 + c]);

/** How far `data` is from `want` at most, as a share of it, where `where` says. */
function farthest(
  data: Pixels,
  want: Light,
  where: (x: number, y: number) => boolean,
) {
  let most = 0;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!where(x, y)) continue;
      const truth = want(x, y);
      for (const [c, v] of rgb(data, x, y).entries()) {
        most = Math.max(most, Math.abs(v / truth[c] - 1));
      }
    }
  }
  return most;
}

/** The most any pixel falls from the one left of it, the light rising across, in 8-bit levels. */
function deepestFall(data: Pixels, from = 1) {
  let most = 0;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = from; x < WIDTH; x++) {
      const before = rgb(data, x - 1, y);
      for (const [c, v] of rgb(data, x, y).entries()) {
        most = Math.max(most, (encoded(before[c]) - encoded(v)) * 255);
      }
    }
  }
  return most;
}

// Not spread into `Math.max`: a picture's worth of arguments is past the stack on a Mac.
const top = (light: ArrayLike<number>) => {
  let most = -Infinity;
  for (let i = 0; i < light.length; i++) most = Math.max(most, light[i]);
  return most;
};

test('a bracket of 8-bit pictures: every light a shot kept comes back within 2 %, past white too, with no seam', async ({
  page,
}) => {
  await start(page);
  const light = lightAt(8);
  const { photo } = await merged(
    page,
    [0, 2, -2].map((stops) => shot(light, stops)),
  );
  const data = await lightOf(page, photo);
  const kept = (x: number, y: number) => top(light(x, y)) < 4 * 0.995;
  expect(farthest(data, light, kept)).toBeLessThan(0.02);
  // What no shot kept is the darkest one's white.
  expect(rgb(data, WIDTH - 1, 0)[0]).toBeCloseTo(4, 1);
  expect(deepestFall(data)).toBeLessThan(0.5);
});

test('a bracket of camera RAWs is merged from the camera data, one undo, and the RAW is as it opened without it', async ({
  page,
}) => {
  await standInLibRaw(page);
  await start(page);
  // Past white in under 0.5 % of the darkest one, so it opened brightened;
  // and its file has another white level and white balance.
  const most = 3.9;
  const off = [0.98, 0.95, 0.99];
  const light = lightAt(most);
  const { photo, others, stepId } = await merged(page, [
    rawFile(0, most),
    rawFile(2, most),
    rawFile(-2, most, off),
  ]);
  const data = await lightOf(page, photo);
  const spark = (x: number, y: number) => x < 4 && y < 4;
  expect(farthest(data, light, (x, y) => !spark(x, y))).toBeLessThan(0.02);
  expect(deepestFall(data, 5)).toBeLessThan(0.5);
  // The spark is past every shot's white: the darkest one's.
  expect(rgb(data, 1, 1)[0]).toBeGreaterThan(3.9);
  // The edits of the other photos do not count: their RAWs' own light does.
  await addLayer(page, 'layer:fill', { color: '#00ff00' }, null, others[0]);
  expect(await lightOf(page, photo)).toEqual(data);

  // Another way of merging, or none, and the RAW rolls its highlights off below white again.
  await setValues(page, stepId, { mode: 'darken' }, null, photo);
  expect(top(await lightOf(page, photo))).toBeLessThanOrEqual(1);
  await undo(page, photo);
  const steps = () => photoOf(page, photo);
  expect(JSON.stringify(await steps())).toContain('layer:raw');
});

/** Cameras' tone curves over sRGB, and the darkest level their 8 bits hold to 2 %. */
const CURVES = [
  {
    name: 'a camera’s tone curve',
    curve: (v: number) => 0.5 * v + 0.5 * v * v * (3 - 2 * v),
    from: 0,
  },
  {
    // Clipped at 0.87 of its white, and slow to get there.
    name: 'a tone curve flat before white',
    curve: (v: number) => {
      const x = Math.min(1, v * 1.15);
      return 0.8 * x * x * (3 - 2 * x) + 0.2 * x;
    },
    from: 60,
  },
];

for (const { name, curve, from } of CURVES)
  test(`JPEGs with ${name}: the reference keeps its look, light past white is kept, with no seam`, async ({
    page,
  }) => {
    await start(page);
    // Even steps of light, so a JPEG's own noise is told from a seam, one of
    // them at the flat curve's last level before white.
    const STEP = 16;
    const light: Light = (x, y) =>
      lightAt(8)(Math.floor(x / STEP) * STEP, Math.floor(y / 32) * 32).map(
        (l) => l * 0.965,
      );
    const files: TestFile[] = [];
    for (const stops of [0, 2, -2]) {
      const png = shot(light, stops, curve);
      const data = await page.evaluate(async (base64) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
        const blob = await canvas.convertToBlob({
          type: 'image/jpeg',
          quality: 1,
        });
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
      }, png.buffer.toString('base64'));
      files.push({
        name: `shot ${stops}.jpg`,
        mimeType: 'image/jpeg',
        buffer: Buffer.from(data),
      });
    }
    const alone = await openImage(page, files[0]);
    const opened = await lightOf(page, alone);
    const { photo } = await merged(page, files);
    const data = await lightOf(page, photo);
    const bright = ([r, g, b]: number[]) =>
      0.2126 * r + 0.7152 * g + 0.0722 * b;
    let inside = 0;
    for (let y = 16; y < HEIGHT; y += 32) {
      let before = 0;
      for (let x = STEP / 2; x < WIDTH; x += STEP) {
        const now = bright(rgb(data, x, y));
        expect(encoded(now) - encoded(before)).toBeGreaterThan(-0.5 / 255);
        before = now;
        const look = rgb(opened, x, y);
        if (top(look) >= linear(254.5 / 255)) continue;
        if (Math.min(...look) < linear(from / 255)) continue;
        inside++;
        expect(Math.abs(now / bright(look) - 1)).toBeLessThan(0.02);
      }
      expect(before).toBeGreaterThan(2);
    }
    expect(inside).toBeGreaterThan(from ? 15 : 30);
  });

test('a hand-held bracket is lined up first', async ({ page }) => {
  await start(page);
  // Blocks of light from 1/16 to 3 of white, the darker shot 3 px across and 2 down.
  const block = (x: number, y: number) => {
    const n = Math.sin(Math.floor(x / 12) * 12.9 + Math.floor(y / 12) * 78.2);
    const v = Math.abs(n * 43758.5) % 1;
    const light = 2 ** (-4 + 5.5 * v);
    return [light, light, light];
  };
  const { photo } = await merged(
    page,
    [shot(block, 0), shot((x, y) => block(x - 3, y - 2), -2)],
    true,
  );
  const data = await lightOf(page, photo);
  let bright = 0;
  for (let y = 18; y < HEIGHT - 12; y += 12) {
    for (let x = 18; x < WIDTH - 12; x += 12) {
      const [want] = block(x, y);
      if (want < 1.2) continue;
      bright++;
      expect(rgb(data, x, y)[0] / want).toBeCloseTo(1, 1);
    }
  }
  expect(bright).toBeGreaterThan(10);
});

test('a RAW whose file is not here any more changes nothing, and is named', async ({
  page,
}) => {
  await standInLibRaw(page);
  await start(page);
  const [photo, other] = await openAll(page, [rawFile(0, 2), rawFile(-2, 2)]);
  // The decoder is gone too: it can't be read again.
  await page.context().unroute('https://cdn.jsdelivr.net/npm/libraw-wasm@*/**');
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/libraw-wasm@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: 'export default async function create() { return { LibRaw: class { open() {} imageData() { return null; } } }; }',
      }),
    );
  const before = await photoOf(page, photo);
  await expect(
    addLayer(
      page,
      'layer:stack',
      { photos: [other], mode: 'light' },
      null,
      photo,
    ),
  ).rejects.toThrow(/RAW file of this photo can't be read again/);
  expect(await photoOf(page, photo)).toEqual(before);
});

/** `files` merged on `page`: the 16-bit file, and whether it was made a band at a time. */
async function mergedOn(page: Page, files: TestFile[]) {
  await start(page);
  const { photo } = await merged(page, files);
  const { bytes } = await exported(page, { photoId: photo, bits: 16 });
  const banded = await page.evaluate(() =>
    (
      window as unknown as { __photoE2E: { bandedMerges(): Promise<number> } }
    ).__photoE2E.bandedMerges(),
  );
  return { bytes, banded: banded > 0 };
}

for (const kind of ['pictures', 'camera RAWs'] as const) {
  test(`past the memory budget the light of ${kind} is merged a band at a time, the same pixels`, async ({
    page,
  }) => {
    test.slow();
    await standInLibRaw(page);
    await start(page);
    const side = (await onSoftwareAdapter(page)) ? 700 : 1400;
    const files = [0, 2, -2].map((stops) =>
      kind === 'camera RAWs'
        ? rawFile(stops, 3.9)
        : {
            name: `big ${stops}.png`,
            mimeType: 'image/png',
            buffer: pixelPng(side, side, (x, y) => {
              const light = 2 ** (-6 + (9 * x) / side) * (1 + y / side / 4);
              const v = 255 * encoded(Math.min(1, light * 2 ** stops));
              return [Math.round(v), Math.round(v), Math.round(v)];
            }),
          },
    );
    const pixels = kind === 'pictures' ? side * side : WIDTH * HEIGHT;
    const whole = await mergedOn(page, files);
    expect(whole.banded).toBe(false);
    const tightPage = await page.context().newPage();
    try {
      // Room for about two of the three shots.
      await tightPage.addInitScript(
        (gigabytes) => {
          Object.defineProperty(Navigator.prototype, 'deviceMemory', {
            get: () => gigabytes,
          });
        },
        (pixels * 16 * 2.5) / 0.7 / 2 ** 30,
      );
      const tight = await mergedOn(tightPage, files);
      expect(tight.banded).toBe(true);
      expect(tight.bytes.equals(whole.bytes)).toBe(true);
    } finally {
      await tightPage.close();
    }
  });
}
