import { expect, pixelPng, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  output,
  setValues,
  start,
} from './agent';

/*
 * Changing a picture's frame by what is in it: Perspective Crop makes a
 * leaning quad a rectangle, and Content-Aware Scale narrows the ground
 * around what stands on it. Both change the photo itself, before the
 * layers on it, so the scene is the photo's own pixels.
 */

test('perspective crop straightens four corners to a rectangle', async ({
  page,
}) => {
  await start(page);
  // A white rectangle (100–300 × 75–225) on dark gray.
  await openImage(page, {
    name: 'quad.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 300, (x, y) =>
      x >= 100 && x < 300 && y >= 75 && y < 225
        ? [255, 255, 255]
        : [32, 32, 32],
    ),
  });
  await addLayer(page, 'layer:perspective-crop', {
    top: { x1: 0.25, y1: 0.25, x2: 0.75, y2: 0.25 },
    bottom: { x1: 0.25, y1: 0.75, x2: 0.75, y2: 0.75 },
  });
  const { width, height } = await output(page);
  expect(Math.abs(width - 200)).toBeLessThanOrEqual(2);
  expect(Math.abs(height - 150)).toBeLessThanOrEqual(2);
  const [middle, corner] = await colorsAt(page, [
    [0.5, 0.5],
    [0.05, 0.05],
  ]);
  expect(middle).toEqual([255, 255, 255]);
  expect(corner[0]).toBeGreaterThan(200);
});

test('content-aware scale narrows the ground and keeps what stands on it', async ({
  page,
}) => {
  await start(page);
  // A red disc 80 px wide in the middle of blue-gray ground.
  await openImage(page, {
    name: 'disc.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 200, (x, y) =>
      ((x - 200) / 40) ** 2 + ((y - 100) / 40) ** 2 <= 1
        ? [224, 48, 32]
        : [96, 128, 160],
    ),
  });
  await addLayer(page, 'layer:content-aware-scale', { width: 60 });
  const { width, height } = await output(page);
  expect(width).toBe(240);
  expect(height).toBe(200);
  // The disc keeps its width: 80 of 240 pixels, not 48.
  const row = await colorsAt(
    page,
    Array.from({ length: 120 }, (_, k): [number, number] => [k / 120, 0.5]),
  );
  const red = row.filter(([r, g]) => r > 180 && g < 100).length;
  expect(red).toBeGreaterThan(34);
});

test('a crop made after the layers leaves them on their pixels', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'ground.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 200, () => [96, 128, 160]),
  });
  // A red circle 40 px wide, its middle at (260, 60).
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: { x: 0.6, y: 0.2, width: 0.1, height: 0.2, rotation: 0 },
  });
  // Keep the right half: the circle's middle is now at (60, 60) of 200.
  await addLayer(page, 'layer:crop', {
    area: { x: 0.5, y: 0, width: 0.5, height: 1 },
    aspect: 'free',
  });
  const { width, height } = await output(page);
  expect([width, height]).toEqual([200, 200]);
  const [middle, left, right, above] = await colorsAt(page, [
    [0.3, 0.3],
    [0.23, 0.3],
    [0.37, 0.3],
    [0.3, 0.23],
  ]);
  // Still a circle 40 px across, where it was on the photo.
  for (const color of [middle, left, right, above]) {
    expect(color[0]).toBeGreaterThan(200);
    expect(color[2]).toBeLessThan(60);
  }
});

test('a smart object in perspective keeps its look through a crop that cuts where it was laid out', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'ground.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 200, () => [96, 128, 160]),
  });
  // A red label laid out flat at (20–100, 50–150), shown at (240–320,
  // 50–150) as a trapezoid: its right edge only from 70 to 130.
  const label = await addLayer(page, 'layer:board');
  const layerId = label.layerId as string;
  await setValues(page, layerId, {
    source: { x: 0.05, y: 0.25, width: 0.2, height: 0.5 },
  });
  await call(page, 'reshape', {
    photoId: null,
    ids: [layerId],
    flip: null,
    skew: null,
    corners: [0.6, 0.25, 0.8, 0.35, 0.8, 0.65, 0.6, 0.75],
    warp: null,
    plane: null,
  });
  await addLayer(
    page,
    'layer:shape',
    {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.05, y: 0.25, width: 0.2, height: 0.5, rotation: 0 },
    },
    layerId,
  );
  const red = (color: number[]) => color[0] > 200 && color[2] < 60;
  const look = async (at: (x: number, y: number) => [number, number]) =>
    (
      await colorsAt(page, [
        at(250, 100),
        at(310, 100),
        at(310, 58),
        at(230, 100),
      ])
    ).map(red);
  // In the photo's pixels: inside, inside at the narrow end, above the
  // slanting top edge, left of it.
  const seen = [true, true, false, false];
  expect(await look((x, y) => [x / 400, y / 200])).toEqual(seen);
  // Keep the right half: the spot it was laid out in is gone, its look stays.
  await addLayer(page, 'layer:crop', {
    area: { x: 0.5, y: 0, width: 0.5, height: 1 },
    aspect: 'free',
  });
  expect(await look((x, y) => [(x - 200) / 200, y / 200])).toEqual(seen);
});
