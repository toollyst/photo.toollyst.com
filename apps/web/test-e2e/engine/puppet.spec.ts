import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  exported,
  newCanvas,
  type Point,
  start,
} from './agent';

/*
 * Puppet Warp: a pin moved drags the picture with it while pins that hold
 * keep their places. On shapes (Illustrator's), the pins bend the vector
 * outline itself: an SVG has it as a path, bent the same.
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

test('pins on a shape bend its outline, a vector the same in SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#2040c0',
    placement: box(0.1, 0.45, 0.8, 0.1),
  });
  const bent = (await call(page, 'reshape', {
    photoId: null,
    ids: [stepId],
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
    pins: {
      pins: [
        { from: [0.1, 0.5], to: [0.1, 0.5] },
        { from: [0.9, 0.5], to: [0.9, 0.2] },
      ],
      mode: null,
    },
  })) as { did: string };
  expect(bent.did).toBe('Puppet warp');
  const points: Point[] = [
    [0.12, 0.5],
    [0.88, 0.5],
    [0.88, 0.21],
  ];
  const isBlue = ([r, g, b]: number[]) => b > 150 && r < 100 && g < 120;
  const canvas = await colorsAt(page, points);
  expect(canvas.map(isBlue)).toEqual([true, false, true]);
  const svg = await exported(page, { format: 'svg' });
  const markup = svg.bytes.toString('utf8');
  expect(markup).toContain('<path');
  expect(markup).not.toContain('<image');
  const { pixels } = await decode(page, svg, points);
  expect(pixels.map((pixel) => isBlue(pixel.slice(0, 3)))).toEqual([
    true,
    false,
    true,
  ]);
});
