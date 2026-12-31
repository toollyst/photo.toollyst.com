import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Illustrator's gradient mesh: colors on a grid of points, flowing between
 * them; made over a shape (Create Gradient Mesh), clipped by it, its
 * points then moved and recolored as values.
 */

test('a mesh flows from color to color, and a moved point takes its color along', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const mesh = {
    columns: 2,
    rows: 2,
    points: [0, 0, 1, 0, 0, 1, 1, 1],
    colors: ['#ff0000', '#0000ff', '#ff0000', '#0000ff'],
  };
  const { stepId } = await addLayer(page, 'layer:gradient-mesh', {
    mesh,
    placement: box(0, 0, 1, 1),
  });
  const [left, middle, right] = await colorsAt(page, [
    [0.02, 0.5],
    [0.5, 0.5],
    [0.98, 0.5],
  ]);
  expect(left[0]).toBeGreaterThan(240);
  expect(right[2]).toBeGreaterThan(240);
  expect(Math.abs(middle[0] - middle[2])).toBeLessThan(20);
  expect(middle[0]).toBeGreaterThan(100);

  // Three columns, the middle one green and pushed right: green on the right.
  await setValues(page, stepId as string, {
    mesh: {
      columns: 3,
      rows: 2,
      points: [0, 0, 0.8, 0, 1, 0, 0, 1, 0.8, 1, 1, 1],
      colors: [
        '#ff0000',
        '#00ff00',
        '#0000ff',
        '#ff0000',
        '#00ff00',
        '#0000ff',
      ],
    },
  });
  const [atPoint, beforeIt] = await colorsAt(page, [
    [0.8, 0.5],
    [0.4, 0.5],
  ]);
  expect(atPoint[1]).toBeGreaterThan(220);
  expect(beforeIt[0]).toBeGreaterThan(beforeIt[2]);
});

test('Create Gradient Mesh lights an ellipse from its middle, clipped by it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#000000');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  const made = await call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId,
    action: 'mesh',
    distance: null,
    join: null,
    tolerance: null,
    columns: 5,
    rows: 5,
    highlight: { to: 'center', amount: 80 },
    at: null,
    color: null,
    width: null,
  });
  expect(made.stepId).toEqual(expect.any(String));
  const [middle, nearEdge, corner] = await colorsAt(page, [
    [0.5, 0.5],
    [0.5, 0.15],
    [0.13, 0.13],
  ]);
  // White toward the middle, red toward the edge, nothing past the ellipse.
  expect(middle[1]).toBeGreaterThan(150);
  expect(nearEdge[0]).toBeGreaterThan(200);
  expect(nearEdge[1]).toBeLessThan(middle[1]);
  expect(corner).toEqual([0, 0, 0]);
});
