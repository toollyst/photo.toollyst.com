import { expect, test } from '../../fixtures';
import { addLayer, box, colorsAt, newCanvas, setValues, start } from '../agent';

/*
 * Illustrator's Repeat: what is on a layer drawn again in a grid, around a
 * circle, or mirrored, and following the artwork as it changes.
 */

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

test('repeats a layer’s artwork in a grid, around a circle, and mirrored', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  // A 20 px square at (20, 20).
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.1, 0.1),
  });
  const { stepId } = await addLayer(
    page,
    'layer:repeat',
    { mode: 'grid', columns: 3, rows: 1, gapX: 0 },
    layerId as string,
  );
  expect(
    await colorsAt(page, [
      [0.25, 0.15],
      [0.35, 0.15],
      [0.45, 0.15],
    ]),
  ).toEqual([RED, RED, WHITE]);

  // Four around the middle: a quarter turn puts one top right.
  await setValues(page, stepId as string, { mode: 'radial', count: 4 });
  expect(
    await colorsAt(page, [
      [0.85, 0.15],
      [0.85, 0.85],
      [0.5, 0.5],
    ]),
  ).toEqual([RED, RED, WHITE]);

  // Mirrored across the upright middle.
  await setValues(page, stepId as string, { mode: 'mirror' });
  expect(
    await colorsAt(page, [
      [0.85, 0.15],
      [0.85, 0.85],
    ]),
  ).toEqual([RED, WHITE]);
});
