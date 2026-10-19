import { expect, test } from '../fixtures';
import { addLayer, box, colorsAt, newCanvas, start } from './agent';

/*
 * Puppet Warp: a pin moved drags the picture with it while pins that hold
 * keep their places.
 */

const pin = (points: number[]) => ({
  points,
  size: 1,
  erase: false,
  color: null,
  soft: null,
});

test('a moved pin drags the picture, held pins keep theirs', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#2040c0',
    placement: box(0.45, 0.4, 0.1, 0.2),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c02020',
    placement: box(0.02, 0.02, 0.08, 0.16),
  });
  await addLayer(page, 'layer:puppet', {
    pins: [
      pin([0.5, 0.5, 0.75, 0.5]),
      pin([0.06, 0.1]),
      pin([0.94, 0.9]),
      pin([0.06, 0.9]),
      pin([0.94, 0.1]),
    ],
    mode: 'rigid',
  });
  const [moved, left, corner] = await colorsAt(page, [
    [0.75, 0.5],
    [0.5, 0.5],
    [0.06, 0.1],
  ]);
  expect(moved[2]).toBeGreaterThan(150);
  expect(moved[0]).toBeLessThan(80);
  expect(left).toEqual([255, 255, 255]);
  expect(corner[0]).toBeGreaterThan(150);
  expect(corner[2]).toBeLessThan(80);
});
