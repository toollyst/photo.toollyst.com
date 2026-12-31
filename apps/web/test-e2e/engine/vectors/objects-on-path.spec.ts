import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Illustrator's Objects on Path as an agent uses it: three red squares
 * spread along a path, and moving the path takes them with it.
 */

const WHITE = [255, 255, 255];
const RED = [255, 0, 0];

test('objects spread along a path follow it when it moves', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const squares: string[] = [];
  for (let i = 0; i < 3; i++) {
    const made = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ff0000',
      placement: box(0, 0, 0.1, 0.1),
    });
    squares.push(made.stepId as string);
  }
  // A path across, drawn with no line of its own.
  const path = await addLayer(page, 'layer:path', {
    path: [
      {
        closed: false,
        points: [
          { x: 0, y: 0.5, in: null, out: null },
          { x: 1, y: 0.5, in: null, out: null },
        ],
      },
    ],
    placement: box(0.1, 0.25, 0.8, 0.1),
  });
  const put = await call(page, 'arrange', {
    photoId: null,
    ids: squares,
    how: 'path',
    within: null,
    gap: null,
    columns: null,
    align: null,
    radius: null,
    start: null,
    turn: null,
    path: path.stepId,
  });
  expect(put.changed).not.toBe(false);
  const along = async (y: number) =>
    colorsAt(page, [
      [0.1, y],
      [0.5, y],
      [0.9, y],
      [0.3, y],
    ]);
  const [first, middle, last, between] = await along(0.3);
  expect(near(first, RED, 12), `${first}`).toBe(true);
  expect(near(middle, RED, 12), `${middle}`).toBe(true);
  expect(near(last, RED, 12), `${last}`).toBe(true);
  expect(near(between, WHITE, 12), `${between}`).toBe(true);
  // The path moved down: the squares go with it.
  await setValues(page, path.stepId as string, {
    placement: box(0.1, 0.65, 0.8, 0.1),
  });
  const moved = await along(0.7);
  for (const color of moved.slice(0, 3)) {
    expect(near(color, RED, 12), `${color}`).toBe(true);
  }
  const [left] = await along(0.3);
  expect(near(left, WHITE, 12), `${left}`).toBe(true);
});
