import { pixelPng } from '@photo/test-assets';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  openImage,
  type Point,
  setValues,
  start,
} from './agent';

/*
 * Lightroom's Detail panel by hand: noise reduction smooths grain and
 * color speckle; sharpening's Detail holds back halos and its Masking
 * keeps it to edges. Smart Sharpen undoes a motion blur by its own shape.
 */

/** A row of points across the left part of the picture, off the edge. */
const ROW: Point[] = Array.from({ length: 24 }, (_, k) => [
  0.04 + k * 0.016,
  0.5,
]);

const spread = (values: number[]) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(
    values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
  );
};

test('noise reduction smooths grain and color speckle', async ({ page }) => {
  await start(page);
  // Taken with its noise: grain put on the photo goes over noise reduction.
  let seed = 7;
  const speck = () => {
    seed = (seed * 48271) % 2147483647;
    return 128 + ((seed % 101) - 50);
  };
  await openImage(page, {
    name: 'grainy.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 200, () => [speck(), speck(), speck()]),
  });
  const grainy = await colorsAt(page, ROW);
  const { stepId } = await addLayer(page, 'layer:noise-reduction', {
    luminance: 100,
    color: 100,
  });
  const smooth = await colorsAt(page, ROW);
  const light = (colors: number[][]) => colors.map((c) => c[0] + c[1] + c[2]);
  const tint = (colors: number[][]) => colors.map((c) => c[0] - c[2]);
  expect(spread(light(smooth))).toBeLessThan(spread(light(grainy)) / 2);
  expect(spread(tint(smooth))).toBeLessThan(spread(tint(grainy)) / 2);
  // At zero it leaves the picture as it was.
  await setValues(page, stepId as string, { luminance: 0, color: 0 });
  expect(await colorsAt(page, ROW)).toEqual(grainy);
});

test('Remove JPEG artifact evens out the steps between 8 × 8 blocks', async ({
  page,
}) => {
  await start(page);
  // Gray blocks a little apart, the grid 3 pixels in, as a cropped JPEG.
  const level = (n: number) => 100 + (Math.floor((n + 5) / 8) % 3) * 6;
  await openImage(page, {
    name: 'blocky.png',
    mimeType: 'image/png',
    buffer: pixelPng(96, 64, (x, y) => {
      const value = level(x) + level(y) - 100;
      return [value, value, value];
    }),
  });
  // Either side of a block's left edge (x 11), half way down a block.
  const at: Point[] = [10, 11].map((x) => [(x + 0.5) / 96, 20.5 / 64]);
  const step = (colors: number[][]) => Math.abs(colors[1][0] - colors[0][0]);
  expect(step(await colorsAt(page, at))).toBe(6);
  await addLayer(page, 'layer:noise-reduction', {
    luminance: 0,
    color: 0,
    jpeg: true,
  });
  expect(step(await colorsAt(page, at))).toBeLessThanOrEqual(2);
});

test('sharpening’s Detail holds back halos; Masking keeps to edges', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#3c3c3c');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#bebebe',
    placement: box(0.5, 0, 0.5, 1),
  });
  // Over the whole picture, not on the light square's layer.
  await call(page, 'select', { photoId: null, id: 'output' });
  const { stepId } = await addLayer(page, 'layer:sharpen', {
    amount: 200,
    radius: 3,
    threshold: 0,
  });
  const beside: Point = [0.5 - 1.5 / 400, 0.5];
  const [free] = await colorsAt(page, [beside]);
  // An unsharp mask darkens the dark side next to the edge: a halo.
  expect(free[0]).toBeLessThan(0x3c - 30);
  await setValues(page, stepId as string, { detail: 0 });
  const [held] = await colorsAt(page, [beside]);
  expect(0x3c - held[0]).toBeLessThanOrEqual(8);
  // Masking leaves the flat parts as they were, the edge still sharpened.
  await setValues(page, stepId as string, { detail: 100, masking: 80 });
  const [flat, edge] = await colorsAt(page, [[0.2, 0.5], beside]);
  expect(flat[0]).toBe(0x3c);
  expect(edge[0]).toBeLessThan(0x3c - 10);
});

test('Smart Sharpen undoes a motion blur along the way it moved', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#3c3c3c');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#bebebe',
    placement: box(0.5, 0, 0.5, 1),
  });
  await call(page, 'select', { photoId: null, id: 'output' });
  await addLayer(page, 'layer:blur', {
    method: 'motion',
    angle: 0,
    distance: 4,
  });
  // How many pixels the edge takes to climb from 10% to 90%.
  const across: Point[] = Array.from({ length: 80 }, (_, k) => [
    (160.5 + k) / 400,
    0.5,
  ]);
  const width = async () => {
    const reds = (await colorsAt(page, across)).map(([red]) => red);
    const low = 0x3c + 0.1 * (0xbe - 0x3c);
    const high = 0x3c + 0.9 * (0xbe - 0x3c);
    return (
      reds.findIndex((red) => red >= high) - reds.findIndex((red) => red > low)
    );
  };
  const blurred = await width();
  expect(blurred).toBeGreaterThan(4);
  await call(page, 'select', { photoId: null, id: 'output' });
  const { stepId } = await addLayer(page, 'layer:sharpen', {
    remove: 'motion',
    angle: 0,
    radius: 4,
    amount: 100,
    threshold: 0,
  });
  expect(await width()).toBeLessThan(blurred * 0.75);
  // Undoing a motion at right angles to it leaves the edge as it was.
  await setValues(page, stepId as string, { angle: 90 });
  expect(Math.abs((await width()) - blurred)).toBeLessThanOrEqual(1);
});
