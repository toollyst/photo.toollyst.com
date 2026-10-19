import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  type Point,
  setValues,
  start,
} from './agent';

/*
 * Lightroom's Detail panel by hand: noise reduction smooths grain and
 * color speckle; sharpening's Detail holds back halos and its Masking
 * keeps it to edges.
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
  await newCanvas(page, 400, 200, '#808080');
  await addLayer(page, 'layer:grain', { amount: 80, size: 1, color: true });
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
