import type { Page } from '@playwright/test';

import { expect, pixelPng, test } from '../../fixtures';
import {
  addLayer,
  call,
  type Exported,
  exported,
  openImage,
  photoOf,
  setValues,
  standInLibRaw,
  start,
} from '../agent';

/*
 * A photo turned, mirrored and straightened under its crop and what is laid
 * over it (docs/build/items/S-15.md, unit 1): what was kept is what is left,
 * and each layer is on the pixels it was put on.
 */

type Rgb = [number, number, number];

const png = (
  width: number,
  height: number,
  color: (x: number, y: number) => Rgb,
) => ({
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: pixelPng(width, height, color),
});

/** Every pixel its own color, near enough. */
const own = (x: number, y: number): Rgb => [
  (x * 3) % 256,
  (y * 5) % 256,
  (x * 7 + y * 11) % 256,
];

const file = async (page: Page) => (await exported(page)).bytes;

/** Its size and pixels, whatever file it is in. */
async function pixelsOf(page: Page) {
  const { width, height, pixels } = await picture(page);
  return Buffer.concat([Buffer.from(`${width}×${height} `), pixels]);
}

const turn = (page: Page, by: string) =>
  call(page, 'straighten', { photoId: null, by });

test('what was cropped is what is left, turned and mirrored, and the very same after four quarters or two mirrors', async ({
  page,
}) => {
  await start(page);
  // The top right of 240 × 160.
  const area = { x: 0.5, y: 0, width: 0.5, height: 0.5 };
  await openImage(page, png(240, 160, own));
  await addLayer(page, 'layer:crop', { area, aspect: 'free' });
  const cropped = await file(page);
  const once: Record<string, Buffer> = {};
  for (const by of ['right', 'left', 'flip-horizontal', 'flip-vertical']) {
    await turn(page, by);
    once[by] = await pixelsOf(page);
    const back = { right: 'left', left: 'right' }[by] ?? by;
    await turn(page, back);
    expect((await file(page)).equals(cropped), `${by} and back`).toBe(true);
  }
  for (let i = 0; i < 4; i++) await turn(page, 'right');
  expect((await file(page)).equals(cropped)).toBe(true);

  // The cropped picture itself, turned.
  const at = (x: number, y: number) => own(120 + x, y);
  const turned = {
    right: png(80, 120, (x, y) => at(y, 79 - x)),
    left: png(80, 120, (x, y) => at(119 - y, x)),
    'flip-horizontal': png(120, 80, (x, y) => at(119 - x, y)),
    'flip-vertical': png(120, 80, (x, y) => at(x, 79 - y)),
  };
  for (const [by, picture] of Object.entries(turned)) {
    await openImage(page, picture);
    expect((await pixelsOf(page)).equals(once[by]), by).toBe(true);
  }
});

test('a crop held at 4:5 is 5:4 once turned, and turned, leveled and mirrored it is the mirror of what was seen', async ({
  page,
}) => {
  await start(page);
  const soft = (x: number, y: number): Rgb => [
    128 + 100 * Math.sin(x / 40),
    128 + 100 * Math.sin(y / 30),
    128 + 60 * Math.sin((x + y) / 50),
  ];
  await openImage(page, png(600, 400, soft));
  await addLayer(page, 'layer:crop', {
    area: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
    aspect: '4:5',
  });
  const sized = async () => {
    const { width, height } = await picture(page);
    return width / height;
  };
  expect(await sized()).toBeCloseTo(4 / 5, 1);
  await turn(page, 'right');
  expect(await sized()).toBeCloseTo(5 / 4, 1);
  await setTurn(page, { angle: 4 });
  const seen = await picture(page);
  await turn(page, 'flip-horizontal');
  const mirrored = await picture(page);
  expect([mirrored.width, mirrored.height]).toEqual([seen.width, seen.height]);
  let far = 0;
  for (let y = 2; y < seen.height - 2; y++) {
    for (let x = 2; x < seen.width - 2; x++) {
      for (let c = 0; c < 3; c++) {
        far = Math.max(
          far,
          Math.abs(seen.at(x, y)[c] - mirrored.at(seen.width - 1 - x, y)[c]),
        );
      }
    }
  }
  expect(far).toBeLessThanOrEqual(3);
});

/** The finished picture's pixels. */
async function picture(page: Page) {
  const made: Exported = await exported(page);
  const { width, height, data } = await page.evaluate(
    async ({ data, type }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const { data: pixels } = context.getImageData(0, 0, width, height);
      let text = '';
      for (let i = 0; i < pixels.length; i += 0x8000) {
        text += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
      }
      return { width, height, data: btoa(text) };
    },
    { data: made.base64, type: made.mimeType },
  );
  const pixels = Buffer.from(data, 'base64');
  return {
    width,
    height,
    pixels,
    at: (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return [pixels[i], pixels[i + 1], pixels[i + 2]];
    },
  };
}

type Canvas = { canvas: { stepId: string; toolId: string }[] };

/** Changes the photo's own turn. */
async function setTurn(page: Page, values: Record<string, unknown>) {
  const { canvas } = (await photoOf(page)) as Canvas;
  const own = canvas.find(({ toolId }) => toolId === 'layer:transform');
  if (own) await setValues(page, own.stepId, values);
  else await addLayer(page, 'layer:transform', values);
}

const GRAY: Rgb = [96, 128, 160];
const GREEN: Rgb = [0, 200, 0];
const BLUE: Rgb = [0, 0, 220];
const PINK: Rgb = [255, 0, 255];
const [W, H] = [1000, 600];

const inEllipse = (x: number, y: number) =>
  ((x + 0.5 - 860) / 60) ** 2 + ((y + 0.5 - 180) / 40) ** 2 <= 1;
const inRect = (x: number, y: number) =>
  x >= 600 && x < 760 && y >= 120 && y < 240;
const inBoth = (x: number, y: number) =>
  (x >= 640 && x < 760 && y >= 300 && y < 380) ||
  (x >= 800 && x < 880 && y >= 320 && y < 460);

/** Three marks, to be covered exactly: by a shape, through an ellipse, through kept pixels. */
const marks = (x: number, y: number): Rgb =>
  inRect(x, y) ? GREEN : inEllipse(x, y) ? BLUE : inBoth(x, y) ? PINK : GRAY;

const share = (x: number, y: number, width: number, height: number) => ({
  x: x / W,
  y: y / H,
  width: width / W,
  height: height / H,
});

type Box = ReturnType<typeof share>;

const selectRect = (
  page: Page,
  { x, y, width, height }: Box,
  how: 'replace' | 'add',
) => pick(page, { kind: 'rect', how, xy: [x, y, width, height] });

const pick = (page: Page, args: Record<string, unknown>) =>
  call(page, 'select_area', {
    photoId: null,
    how: 'replace',
    xy: null,
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
    ...args,
  });

const selection = (page: Page, action: string, ids: string[] | null) =>
  call(page, 'selection', {
    photoId: null,
    action,
    ids,
    amount: null,
    color: null,
    refine: null,
  });
const maskWith = (page: Page, id: string) => selection(page, 'mask', [id]);
const letGo = (page: Page) => selection(page, 'deselect', null);

/** Covers the marks in red; the id of the layer with the ellipse. */
async function cover(page: Page) {
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    strokeWidth: 0,
    placement: { ...share(600, 120, 160, 120), rotation: 0 },
  });
  const { stepId } = await addLayer(page, 'layer:fill', {
    color: '#ff0000',
    mask: 'ellipse',
    maskArea: share(800, 140, 120, 80),
    maskFeather: 0,
  });
  for (const [how, area] of [
    ['replace', share(640, 300, 120, 80)],
    ['add', share(800, 320, 80, 140)],
  ] as const) {
    await selectRect(page, area, how);
  }
  const pixels = await addLayer(page, 'layer:fill', { color: '#ff0000' });
  await maskWith(page, pixels.stepId as string);
  await letGo(page);
  return { ellipse: stepId as string, pixels: pixels.stepId as string };
}

/** How many pixels are red, and how many still show a mark. */
async function covered(page: Page) {
  const seen = await picture(page);
  let red = 0;
  let mark = 0;
  for (let y = 0; y < seen.height; y++) {
    for (let x = 0; x < seen.width; x++) {
      const pixel = seen.at(x, y);
      const is = (color: Rgb) =>
        color.every((value, c) => Math.abs(value - pixel[c]) < 60);
      if (is([255, 0, 0])) red++;
      else if (is(GREEN) || is(BLUE) || is(PINK)) mark++;
    }
  }
  return { red, mark, width: seen.width, height: seen.height };
}

const RIGHT = { x: 0.5, y: 0, width: 0.5, height: 1 };

test('a shape, an ellipse mask and a mask of kept pixels cover what they covered, however the photo is turned and cropped', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await start(page);
  await openImage(page, png(W, H, marks));
  await cover(page);
  const { red, mark } = await covered(page);
  // 160 × 120, π · 60 · 40, 120 × 80 and 80 × 140.
  expect(Math.abs(red - (19_200 + 7540 + 9600 + 11_200))).toBeLessThan(200);
  expect(mark).toBeLessThan(40);
  const stays = async (name: string, edges: number) => {
    const now = await covered(page);
    expect(now.mark, name).toBeLessThan(edges);
    expect(Math.abs(now.red - red), name).toBeLessThan(edges * 2);
    return now;
  };
  const crop = await addLayer(page, 'layer:crop', {
    area: RIGHT,
    aspect: 'free',
  });
  await stays('cropped', 40);
  for (const by of ['right', 'flip-horizontal', 'left', 'flip-vertical']) {
    await turn(page, by);
    await stays(by, 40);
  }
  await setTurn(page, { rotate: 0, flipH: false, flipV: false });
  await setValues(page, crop.stepId as string, {
    area: { x: 0, y: 0, width: 1, height: 1 },
  });
  for (const angle of [1.4, 12]) {
    // Along the marks' edges a pixel is of both: 1800 px of them.
    await setTurn(page, { angle, edges: 'expand' });
    await stays(`${angle}°`, 700);
  }
  await setTurn(page, { angle: 0 });
  const level = await covered(page);
  expect(level).toEqual({ red, mark, width: W, height: H });
});

test('the same on a RAW whose exposure was changed, and on a photo with its lens corrected', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const values: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (const value of marks(x, y)) values.push(value ? 30_000 : 0);
    }
  }
  await standInLibRaw(page, W, H, values);
  await start(page);
  await openImage(page, {
    name: 'photo.dng',
    mimeType: 'image/x-adobe-dng',
    buffer: Buffer.from('raw'),
  });
  await addLayer(page, 'layer:raw', { exposure: -1 });
  await cover(page);
  const { red } = await covered(page);
  await addLayer(page, 'layer:crop', { area: RIGHT, aspect: 'free' });
  await turn(page, 'right');
  expect(Math.abs((await covered(page)).red - red)).toBeLessThan(40);

  await openImage(page, png(W, H, marks));
  await addLayer(page, 'layer:lens-correction', {
    vignette: 30,
    distortion: 2,
  });
  await cover(page);
  const seen = await covered(page);
  await turn(page, 'right');
  await turn(page, 'flip-horizontal');
  const now = await covered(page);
  expect(Math.abs(now.red - seen.red)).toBeLessThan(40);
  expect(Math.abs(now.mark - seen.mark)).toBeLessThan(40);
});

test('a mask of kept pixels is drawn from its own pixels on a photo cropped close', async ({
  page,
}) => {
  await start(page);
  // Every other 4 px near the right edge is green: picked by its color.
  const striped = (x: number) => x >= 900 && x % 8 < 4;
  await openImage(
    page,
    png(W, H, (x) => (striped(x) ? GREEN : GRAY)),
  );
  await pick(page, {
    kind: 'color',
    xy: [900.5 / W, 0.5],
    tolerance: 20,
    contiguous: false,
  });
  const { stepId } = await addLayer(page, 'layer:fill', { color: '#ff0000' });
  await maskWith(page, stepId as string);
  await letGo(page);
  const maskOf = async () =>
    JSON.stringify(await photoOf(page, null, stepId as string));
  expect(await maskOf()).toContain('"pixels"');
  const crop = await addLayer(page, 'layer:crop', {
    area: { x: 0.9, y: 0.4, width: 0.1, height: 0.2 },
    aspect: 'free',
  });
  const close = await picture(page);
  expect([close.width, close.height]).toEqual([100, 120]);
  const row = Array.from({ length: 100 }, (_, x) => close.at(x, 60));
  expect(row.map(([r]) => r > 250)).toEqual(row.map((_, x) => x % 8 < 4));
  // The crop gone, it is the mask it was.
  await call(page, 'remove', { photoId: null, id: crop.stepId as string });
  expect(await maskOf()).toContain('"pixels"');
});
