import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  type Color,
  colorsAt,
  near,
  newCanvas,
  setValues,
  start,
} from './agent';

/*
 * Photoshop's Adaptive Wide Angle, as an agent does it: a slanted horizon
 * traced as a level line comes out level, along the row through its middle.
 */

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

/** Whether each color is near the one expected there. */
const alike = (colors: Color[], expected: number[][]) =>
  colors.map((color, i) => near(color, expected[i], 8));

test('a traced horizon comes out level', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  // A horizon from (82, 80) to (318, 120), 8 px thick.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: { ...box(0.2, 0.48, 0.6, 0.04), rotation: 9.46 },
  });
  const ROW: [number, number][] = [
    [0.3, 0.5],
    [0.5, 0.5],
    [0.7, 0.5],
  ];
  expect(alike(await colorsAt(page, ROW), [WHITE, BLACK, WHITE])).toEqual([
    true,
    true,
    true,
  ]);

  const { stepId } = await addLayer(page, 'layer:wide-angle', {
    correction: 'perspective',
    horizontals: [
      {
        points: [0.2, 0.4, 0.8, 0.6],
        size: 1,
        erase: false,
        color: null,
        soft: null,
      },
    ],
  });
  expect(alike(await colorsAt(page, ROW), [BLACK, BLACK, BLACK])).toEqual([
    true,
    true,
    true,
  ]);

  // Undoing a fisheye keeps the middle where it was.
  await setValues(page, stepId as string, {
    correction: 'fisheye',
    horizontals: [],
  });
  expect(alike(await colorsAt(page, [[0.5, 0.5]]), [BLACK])).toEqual([true]);
});
