import {
  decodeExr,
  decodePngFloat,
  decodeTiffFloat,
  densityOf,
  type FloatPicture,
} from '@photo/engine/testing';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  exported,
  newCanvas,
  start,
  unzip,
} from './agent';

/*
 * Deep files made a band at a time (E-06), as an agent's export gives
 * them: each format larger than one band of its strips, read back by our
 * own decoders as the same picture; one shrunk to a size limit, read from
 * the GPU at several sizes; and one an artboard, each cut on the GPU.
 */

type Page = Parameters<typeof start>[0];

const WIDTH = 900;
const HEIGHT = 700;

/** A canvas with a slanted ramp, see-through at its corners. */
async function ramp(page: Page) {
  await start(page);
  await newCanvas(page, WIDTH, HEIGHT, 'transparent', 'deep');
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fillStyle: 'gradient',
    fill: '#102040',
    fillEnd: '#f0c080',
    fillAngle: 30,
    placement: box(0, 0, 1, 1),
  });
}

const encoded = (l: number) =>
  l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;

const decoders: Record<string, (bytes: Uint8Array) => Promise<FloatPicture>> = {
  'image/png': decodePngFloat,
  'image/tiff': decodeTiffFloat,
  'image/x-exr': decodeExr,
};

async function readBack(type: string, bytes: Uint8Array) {
  const picture = await decoders[type](bytes);
  if (picture.linear) {
    for (let i = 0; i < picture.data.length; i++) {
      if (i % 4 !== 3) picture.data[i] = encoded(picture.data[i]);
    }
  }
  return picture;
}

/** How far two pictures are apart at most, where neither is nearly clear. */
function apart(a: FloatPicture, b: FloatPicture) {
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let most = 0;
  for (let p = 0; p < a.data.length; p += 4) {
    most = Math.max(most, Math.abs(a.data[p + 3] - b.data[p + 3]));
    if (a.data[p + 3] < 0.5) continue;
    for (let c = 0; c < 3; c++) {
      most = Math.max(most, Math.abs(a.data[p + c] - b.data[p + c]));
    }
  }
  return most;
}

test('every deep format holds the same picture, from its first row to its last', async ({
  page,
}) => {
  await ramp(page);
  const step = await addLayer(page, 'layer:encode', {
    format: 'image/tiff',
    depth: 32,
  });
  const whole = await exported(page);
  const truth = await readBack('image/tiff', new Uint8Array(whole.bytes));
  expect([truth.width, truth.height, truth.bits]).toEqual([WIDTH, HEIGHT, 32]);
  // The middle is drawn, the corners clear.
  const at = (x: number, y: number) => truth.data[(y * WIDTH + x) * 4 + 3];
  expect([at(WIDTH / 2, HEIGHT / 2), at(0, HEIGHT - 1)]).toEqual([1, 0]);
  for (const [format, depth, within] of [
    ['image/png', 16, 2 / 65535],
    ['image/tiff', 16, 2 / 65535],
    ['image/x-exr', 16, 1 / 1000],
    ['image/x-exr', 32, 1e-5],
  ] as const) {
    await call(page, 'set_values', {
      photoId: null,
      stepId: step.stepId,
      values: { format, depth },
      props: null,
    });
    const file = await exported(page);
    expect(file.mimeType).toBe(format);
    const read = await readBack(format, new Uint8Array(file.bytes));
    expect(read.bits).toBe(depth);
    expect(apart(truth, read)).toBeLessThanOrEqual(within);
  }
});

test('a deep file under a size limit is shrunk to it, whole', async ({
  page,
}) => {
  await ramp(page);
  await addLayer(page, 'layer:encode', {
    format: 'image/tiff',
    depth: 16,
    mode: 'size',
    targetKB: 40,
    shrink: true,
  });
  const file = await exported(page);
  expect(file.mimeType).toBe('image/tiff');
  expect(file.bytes.length).toBeLessThanOrEqual(40_000);
  const read = await readBack('image/tiff', new Uint8Array(file.bytes));
  expect(read.bits).toBe(16);
  expect(read.width).toBeLessThan(WIDTH);
  expect(read.width / read.height).toBeCloseTo(WIDTH / HEIGHT, 1);
  const middle =
    (Math.floor(read.height / 2) * read.width + read.width / 2) | 0;
  expect(read.data[middle * 4 + 3]).toBe(1);
  // Asked again, it is made again: nothing was let go too early or twice.
  expect((await exported(page)).bytes.equals(file.bytes)).toBe(true);
});

test('each artboard is a deep file of its own part', async ({ page }) => {
  await start(page);
  await call(page, 'new_canvas', {
    width: 300,
    height: 200,
    background: '#ffffff',
    name: 'cards',
    pages: 2,
    gap: 50,
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    // The second page: 350–650 of 650.
    placement: box(350 / 650, 0, 300 / 650, 1),
  });
  await addLayer(page, 'layer:encode', { format: 'image/tiff', depth: 32 });
  const files = unzip((await exported(page)).bytes);
  expect(files).toHaveLength(2);
  const colors = [];
  for (const { bytes } of files) {
    const read = await readBack('image/tiff', new Uint8Array(bytes));
    expect([read.width, read.height, read.bits]).toEqual([300, 200, 32]);
    expect(densityOf(new Uint8Array(bytes))).toBe(72);
    colors.push([...read.data.subarray(-4)].map((v) => Math.round(v * 255)));
  }
  expect(colors).toEqual([
    [255, 255, 255, 255],
    [255, 0, 0, 255],
  ]);
});
