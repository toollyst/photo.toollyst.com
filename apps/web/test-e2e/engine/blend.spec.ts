import { expect, test } from '../fixtures';
import { addLayer, box, call, colorsAt, near, newCanvas, start } from './agent';

/*
 * Illustrator's Blend: the steps between two shapes, their boxes and
 * colors eased.
 */

test('blends two shapes into the steps between them', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const from = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#000000',
    placement: box(0, 0.4, 0.2, 0.2),
  });
  const to = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.8, 0.4, 0.2, 0.2),
  });
  const { stepIds } = await call(page, 'blend', {
    photoId: null,
    from: from.stepId,
    to: to.stepId,
    count: 3,
  });
  expect(stepIds).toHaveLength(3);
  // The middle one, halfway in place and color.
  const [middle, between] = await colorsAt(page, [
    [0.5, 0.5],
    [0.5, 0.15],
  ]);
  expect(near(middle, [0, 0, 128], 2)).toBe(true);
  expect(between).toEqual([255, 255, 255]);
});
