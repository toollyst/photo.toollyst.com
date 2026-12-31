import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  type Color,
  call,
  colorsAt,
  near,
  newCanvas,
  start,
} from '../agent';

/*
 * Photoshop's Vanishing Point, as an agent does it: a red tile far up a
 * floor going away, cloned near the front along the floor. It lands as
 * wide as the floor has grown there (twice); a plain clone stays its size.
 */

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];
/** The floor: narrow at the top, the whole width at the bottom. */
const FLOOR = [0.4, 0, 0.6, 0, 1, 1, 0, 1];

/** Whether each color is near the one expected there. */
const alike = (colors: Color[], expected: number[][]) =>
  colors.map((color, i) => near(color, expected[i]));

test('clones a tile along a floor, bigger where the floor is nearer', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  // A tile 20 px wide where the floor is 0.44 of the width across.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.475, 0.27, 0.05, 0.06),
  });
  const clone = (plane: number[] | null) =>
    call(page, 'retouch', {
      photoId: null,
      kind: 'clone',
      strokes: [{ size: 40, points: [0.5, 0.85], from: [0.5, 0.3] }],
      box: null,
      by: null,
      stepId: null,
      plane,
    });

  // Near the front the floor is 0.88 across: the tile lands 40 px wide.
  const { stepId } = await clone(FLOOR);
  const ACROSS: [number, number][] = [
    [0.5, 0.85],
    [0.535, 0.85],
    [0.465, 0.85],
    [0.575, 0.85],
  ];
  expect(alike(await colorsAt(page, ACROSS), [RED, RED, RED, WHITE])).toEqual([
    true,
    true,
    true,
    true,
  ]);

  // Without the plane, the same stroke copies the tile as it is.
  await call(page, 'remove', { photoId: null, id: stepId });
  await clone(null);
  expect(
    alike(await colorsAt(page, ACROSS), [RED, WHITE, WHITE, WHITE]),
  ).toEqual([true, true, true, true]);
});

test('copies a box along a floor, bigger where the floor is nearer', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.475, 0.27, 0.05, 0.06),
  });
  // The box round the tile, copied 0.55 down the picture along the floor.
  await call(page, 'retouch', {
    photoId: null,
    kind: 'extend',
    strokes: null,
    box: [0.45, 0.24, 0.1, 0.12],
    by: [0, 0.55],
    stepId: null,
    plane: FLOOR,
  });
  // It lands twice as wide, and the tile is still where it was.
  expect(
    alike(
      await colorsAt(page, [
        [0.5, 0.85],
        [0.535, 0.85],
        [0.465, 0.85],
        [0.575, 0.85],
        [0.5, 0.3],
      ]),
      [RED, RED, RED, WHITE, RED],
    ),
  ).toEqual([true, true, true, true, true]);
});
