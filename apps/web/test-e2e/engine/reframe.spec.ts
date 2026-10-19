import { expect, test } from '../fixtures';
import { addLayer, box, colorsAt, newCanvas, output, start } from './agent';

/*
 * Changing a picture's frame by what is in it: Perspective Crop makes a
 * leaning quad a rectangle, and Content-Aware Scale narrows the ground
 * around what stands on it.
 */

test('perspective crop straightens four corners to a rectangle', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#202020');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.25, 0.25, 0.5, 0.5),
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
  await newCanvas(page, 400, 200, '#6080a0');
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#e03020',
    placement: box(0.4, 0.3, 0.2, 0.4),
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
