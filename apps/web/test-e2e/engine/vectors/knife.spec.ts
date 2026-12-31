import { expect, stubPaper, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  photoOf,
  start,
  undo,
} from '../agent';

/*
 * Illustrator's Knife, as an agent does it: a line drawn across a filled
 * shape cuts it into pieces where it was, painted as it was, each one its
 * own shape to move.
 */

test('cuts a shape along a line into pieces that move apart, and undo makes it whole', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  // Red 0.1–0.5 across.
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.2, 0.4, 0.6),
  });
  const { stepIds, did } = (await call(page, 'shape_builder', {
    photoId: null,
    ids: [red.stepId],
    merge: null,
    erase: null,
    // Down through the middle.
    knife: [0.3, 0, 0.3, 1],
    intertwine: null,
  })) as { stepIds: string[]; did: string };
  expect(did).toBe('Knife');
  expect(stepIds).toHaveLength(2);
  const POINTS: [number, number][] = [
    [0.2, 0.5],
    [0.4, 0.5],
    [0.6, 0.5],
  ];
  // Cut, it looks as it did.
  expect(await colorsAt(page, POINTS)).toEqual([
    [255, 0, 0],
    [255, 0, 0],
    [255, 255, 255],
  ]);

  // One piece moved on by a quarter goes alone: the left one (0.1–0.3) or
  // the right one (0.3–0.5), whichever came first.
  await call(page, 'transform', {
    photoId: null,
    ids: [stepIds[0]],
    to: null,
    by: [0.25, 0],
    scale: null,
    rotate: null,
  });
  expect([
    [
      [255, 255, 255],
      [255, 0, 0],
      [255, 255, 255],
    ],
    [
      [255, 0, 0],
      [255, 255, 255],
      [255, 0, 0],
    ],
  ]).toContainEqual(await colorsAt(page, POINTS));

  await undo(page);
  await undo(page);
  expect(await colorsAt(page, POINTS)).toEqual([
    [255, 0, 0],
    [255, 0, 0],
    [255, 255, 255],
  ]);
  // The shape whole again, not its pieces.
  const whole = JSON.stringify(await photoOf(page));
  expect(whole).toContain(red.stepId as string);
  expect(whole).not.toContain(stepIds[0]);
});
