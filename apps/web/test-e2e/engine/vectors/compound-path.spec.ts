import { expect, test } from '../../fixtures';
import { addLayer, box, call, colorsAt, newCanvas, start } from '../agent';

/*
 * Illustrator's Object › Compound Path, as an agent does it: shapes made
 * one path of all their outlines (combine_shapes compound), a hole where
 * they overlap, and released again (path_ops release).
 */

test('Make Compound Path cuts a hole where the shapes overlap; Release fills it again', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const outer = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  const inner = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.35, 0.35, 0.3, 0.3),
  });
  const made = await call(page, 'combine_shapes', {
    photoId: null,
    ids: [outer.stepId, inner.stepId],
    op: 'compound',
  });
  const [rim, hole] = await colorsAt(page, [
    [0.2, 0.2],
    [0.5, 0.5],
  ]);
  expect(rim).toEqual([255, 0, 0]);
  expect(hole).toEqual([255, 255, 255]);

  const released = await call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId: made.stepId,
    action: 'release',
    distance: null,
    join: null,
    tolerance: null,
    columns: null,
    rows: null,
    highlight: null,
    at: null,
    color: null,
    width: null,
  });
  expect(released.stepIds).toHaveLength(2);
  const [still, filled] = await colorsAt(page, [
    [0.2, 0.2],
    [0.5, 0.5],
  ]);
  expect(still).toEqual([255, 0, 0]);
  expect(filled).toEqual([255, 0, 0]);
});
