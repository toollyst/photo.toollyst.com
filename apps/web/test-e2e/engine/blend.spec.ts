import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  setValues,
  start,
} from './agent';

/*
 * Illustrator's Blend: the steps between two shapes, their boxes and
 * colors eased; a live blend makes them again when an end changes.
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

test('a live blend follows an end recolored, until released', async ({
  page,
}) => {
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
  const made = await call(page, 'blend', {
    photoId: null,
    from: from.stepId,
    to: to.stepId,
    count: 3,
    live: { spacing: 'steps' },
  });
  const stepIds = made.stepIds as string[];
  expect(stepIds).toHaveLength(3);
  const middle = async () => (await colorsAt(page, [[0.5, 0.5]]))[0];
  expect(near(await middle(), [0, 0, 128], 2)).toBe(true);
  // The end turned red: the middle eases to it.
  await setValues(page, to.stepId as string, { fill: '#ff0000' });
  expect(near(await middle(), [128, 0, 0], 2), `${await middle()}`).toBe(true);
  // Five steps, then released: only the ends are left.
  const more = await call(page, 'blend', {
    photoId: null,
    from: stepIds[0],
    to: null,
    count: 5,
    live: { action: 'change', spacing: 'steps' },
  });
  expect(more.stepIds).toHaveLength(5);
  await call(page, 'blend', {
    photoId: null,
    from: from.stepId,
    to: null,
    count: null,
    live: { action: 'release' },
  });
  expect(await middle()).toEqual([255, 255, 255]);
});
