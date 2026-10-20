import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  start,
} from './agent';

/*
 * Photoshop's Perspective Warp, as an agent does it: a plane over the left
 * half, its far edge squeezed, turns what is on it as if seen from the
 * side, its middle where it was. Then its slanted edges stood up.
 */

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

const quad = (...points: number[]) => ({
  points,
  size: 1,
  erase: false,
  color: null,
  soft: null,
});

test('a plane’s far edge squeezed turns what is on it, and its edges stand up', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  // A black square on the left wall, x 40–120, y 60–140.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0.1, 0.3, 0.2, 0.4),
  });
  const corner: [number, number] = [110 / 400, 65 / 200];
  const middle: [number, number] = [0.2, 0.5];
  expect(
    (await colorsAt(page, [corner, middle])).map((color, k) =>
      near(color, [BLACK, BLACK][k], 8),
    ),
  ).toEqual([true, true]);

  const { stepId } = await addLayer(page, 'layer:perspective-warp', {
    planes: [quad(0, 0, 0.5, 0, 0.5, 1, 0, 1)],
    warped: [quad(0, 0, 0.52, 0.25, 0.48, 0.75, 0, 1)],
  });
  // The square's far top corner is now below what was over it.
  const [after, still] = await colorsAt(page, [corner, middle]);
  expect(near(after, WHITE, 8)).toBe(true);
  expect(near(still, BLACK, 8)).toBe(true);

  await call(page, 'reshape', {
    photoId: null,
    ids: [stepId],
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
    straighten: 'vertical',
  });
  const read = await photoOf(page, null, stepId as string);
  const [warped] = (read as { values: { warped: { points: number[] }[] } })
    .values.warped;
  expect(warped.points[2]).toBeCloseTo(0.5, 3);
  expect(warped.points[4]).toBeCloseTo(0.5, 3);
});
