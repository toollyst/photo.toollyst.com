import { expect, pixelPng, test } from '../../fixtures';
import {
  addLayer,
  colorsAt,
  openImage,
  output,
  setValues,
  start,
} from '../agent';

/*
 * Photomerge: two overlapping shots of a scene stitched back into it. The
 * shots are cut from one picture of boxes, the second darker, so where the
 * stitch lands, and that its exposure was evened out, can be read off.
 */

const WIDTH = 600;
const HEIGHT = 300;
const SHOT = 360;
const FROM = 240;

/** The scene: gray boxes everywhere, the same every run. */
function scene(): Uint8Array {
  const out = new Uint8Array(WIDTH * HEIGHT).fill(128);
  let seed = 11;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let k = 0; k < (WIDTH * HEIGHT) / 120; k++) {
    const w = 5 + next() * 25;
    const h = 5 + next() * 25;
    const x0 = Math.floor(next() * WIDTH);
    const y0 = Math.floor(next() * HEIGHT);
    const v = 30 + next() * 200;
    for (let y = y0; y < Math.min(HEIGHT, y0 + h); y++) {
      for (let x = x0; x < Math.min(WIDTH, x0 + w); x++) out[y * WIDTH + x] = v;
    }
  }
  return out;
}

const shot = (all: Uint8Array, from: number, gain: number, name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(SHOT, HEIGHT, (x, y) => {
    const v = Math.min(255, Math.round(all[y * WIDTH + from + x] * gain));
    return [v, v, v];
  }),
});

test('a panorama stitches two shots back into the scene, exposure evened out', async ({
  page,
}) => {
  await start(page);
  const all = scene();
  const right = await openImage(page, shot(all, FROM, 0.85, 'right.png'));
  const left = await openImage(page, shot(all, 0, 1, 'left.png'));
  const stepId = (
    await addLayer(
      page,
      'layer:panorama',
      { photos: [right], layout: 'perspective' },
      null,
      left,
    )
  ).stepId as string;
  const { width, height } = await output(page, [], left);
  expect(Math.abs(width - WIDTH)).toBeLessThanOrEqual(2);
  expect(Math.abs(height - HEIGHT)).toBeLessThanOrEqual(2);
  // Each side sits where it was in the scene, the darker shot brought up.
  const points: [number, number][] = [
    [0.1, 0.3],
    [0.3, 0.7],
    [0.5, 0.5],
    [0.75, 0.4],
    [0.92, 0.6],
  ];
  const colors = await colorsAt(page, points, left);
  points.forEach(([x, y], k) => {
    const truth =
      all[Math.round(y * (HEIGHT - 1)) * WIDTH + Math.round(x * (WIDTH - 1))];
    expect(Math.abs(colors[k][0] - truth)).toBeLessThan(30);
  });

  // Reposition stitches the same; a cylinder bends it a little narrower.
  await setValues(page, stepId, { layout: 'reposition' }, null, left);
  expect((await output(page, [], left)).width).toBeGreaterThan(WIDTH - 4);
  await setValues(
    page,
    stepId,
    { layout: 'cylindrical', crop: true },
    null,
    left,
  );
  const wrapped = await output(page, [], left);
  expect(wrapped.width).toBeGreaterThan(WIDTH * 0.85);
  expect(wrapped.width).toBeLessThan(WIDTH + 4);
});

test('a panorama of shots that share nothing says so and leaves the photo', async ({
  page,
}) => {
  await start(page);
  const all = scene();
  const flat = {
    name: 'flat.png',
    mimeType: 'image/png',
    buffer: pixelPng(SHOT, HEIGHT, () => [90, 90, 90]),
  };
  const other = await openImage(page, flat);
  const photo = await openImage(page, shot(all, 0, 1, 'left.png'));
  await addLayer(page, 'layer:panorama', { photos: [other] }, null, photo);
  const { width } = await output(page, [], photo);
  expect(width).toBe(SHOT);
});

test('boundary warp bends a wrapped panorama’s edge out to its rectangle, and fill edges fills it', async ({
  page,
}) => {
  await start(page);
  const all = scene();
  const right = await openImage(page, shot(all, FROM, 1, 'right.png'));
  const left = await openImage(page, shot(all, 0, 1, 'left.png'));
  const stepId = (
    await addLayer(
      page,
      'layer:panorama',
      { photos: [right], layout: 'cylindrical' },
      null,
      left,
    )
  ).stepId as string;
  const corners: [number, number][] = [
    [0.003, 0.003],
    [0.997, 0.003],
    [0.003, 0.997],
    [0.997, 0.997],
  ];
  const alphas = async () =>
    (await output(page, corners, left)).pixels.map((pixel) => pixel[3]);
  const wrapped = await output(page, corners, left);
  // The cylinder bows the shots: clear round the corners.
  expect(wrapped.pixels.some((pixel) => pixel[3] < 128)).toBe(true);

  await setValues(page, stepId, { boundaryWarp: 100 }, null, left);
  const warped = await output(page, corners, left);
  expect(warped.width).toBe(wrapped.width);
  expect(warped.height).toBe(wrapped.height);
  expect(warped.pixels.every((pixel) => pixel[3] > 200)).toBe(true);

  // Cropped after the warp, more is kept than a crop alone keeps.
  await setValues(page, stepId, { crop: true }, null, left);
  const kept = await output(page, [], left);
  await setValues(page, stepId, { boundaryWarp: 0 }, null, left);
  const cropped = await output(page, [], left);
  expect(kept.width * kept.height).toBeGreaterThan(
    cropped.width * cropped.height,
  );

  // Fill edges: the clear filled from the picture, nothing cropped off.
  await setValues(page, stepId, { crop: false, fillEdges: true }, null, left);
  const filled = await output(page, [], left);
  expect(filled.width).toBe(wrapped.width);
  expect(filled.height).toBe(wrapped.height);
  expect(await alphas()).toEqual([255, 255, 255, 255]);
});

test('a panorama warped half way has the rest filled, at its own size', async ({
  page,
}) => {
  await start(page);
  const all = scene();
  const right = await openImage(page, shot(all, FROM, 1, 'right.png'));
  const left = await openImage(page, shot(all, 0, 1, 'left.png'));
  const stepId = (
    await addLayer(
      page,
      'layer:panorama',
      { photos: [right], layout: 'cylindrical', boundaryWarp: 50 },
      null,
      left,
    )
  ).stepId as string;
  const corners: [number, number][] = [
    [0.003, 0.003],
    [0.997, 0.003],
    [0.003, 0.997],
    [0.997, 0.997],
  ];
  // Half way, some of the clear is left.
  const half = await output(page, corners, left);
  expect(half.pixels.some((pixel) => pixel[3] < 128)).toBe(true);

  await setValues(page, stepId, { fillEdges: true }, null, left);
  const filled = await output(page, corners, left);
  expect(filled.width).toBe(half.width);
  expect(filled.height).toBe(half.height);
  expect(filled.pixels.map((pixel) => pixel[3])).toEqual([255, 255, 255, 255]);
});

test('straightening grows the canvas and fills its corners from the picture', async ({
  page,
}) => {
  await start(page);
  const photo = await openImage(page, shot(scene(), 0, 1, 'tilted.png'));
  const corners: [number, number][] = [
    [0.01, 0.01],
    [0.99, 0.01],
    [0.99, 0.99],
    [0.01, 0.99],
  ];
  const middle: [number, number] = [0.5, 0.5];
  const stepId = (
    await addLayer(
      page,
      'layer:transform',
      { angle: 8, edges: 'expand' },
      null,
      photo,
    )
  ).stepId as string;
  const grown = await output(page, [...corners, middle], photo);
  // Grown, its corners clear.
  expect(grown.width).toBeGreaterThan(SHOT);
  expect(grown.pixels.slice(0, 4).every((pixel) => pixel[3] === 0)).toBe(true);

  await setValues(page, stepId, { edges: 'fill' }, null, photo);
  const filled = await output(page, [...corners, middle], photo);
  expect(filled.width).toBe(grown.width);
  expect(filled.height).toBe(grown.height);
  // The corners filled with the boxes' grays; the picture as it was.
  for (const pixel of filled.pixels.slice(0, 4)) {
    expect(pixel[3]).toBe(255);
    expect(pixel[0]).toBe(pixel[1]);
  }
  expect(filled.pixels[4]).toEqual(grown.pixels[4]);
});
