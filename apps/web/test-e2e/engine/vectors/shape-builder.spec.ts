import { expect, stubPaper, test } from '../../fixtures';
import { addLayer, box, call, colorsAt, newCanvas, start } from '../agent';

/*
 * Illustrator's Shape Builder: a stroke joins the regions overlapping shapes
 * make where it goes, a click takes one away, and a shape neither touches
 * stays the live shape it is.
 */

test('merges the regions a stroke crosses and erases the one clicked', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  // Red 0.1–0.5, blue 0.3–0.7, overlapping 0.3–0.5.
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.2, 0.4, 0.6),
  });
  const blue = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.3, 0.2, 0.4, 0.6),
  });
  const apart = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#00ff00',
    placement: box(0.8, 0.2, 0.15, 0.3),
  });
  const { stepIds } = await call(page, 'shape_builder', {
    photoId: null,
    ids: [red.stepId, blue.stepId, apart.stepId],
    // From the red-only region into the overlap: one red piece.
    merge: [[0.2, 0.5, 0.4, 0.5]],
    // The blue-only region goes.
    erase: [0.6, 0.5],
    knife: null,
    intertwine: null,
  });
  expect(stepIds).toHaveLength(2);
  expect(stepIds).toContain(apart.stepId);
  const [left, overlap, right] = await colorsAt(page, [
    [0.2, 0.5],
    [0.4, 0.5],
    [0.6, 0.5],
  ]);
  expect(left).toEqual([255, 0, 0]);
  expect(overlap).toEqual([255, 0, 0]);
  expect(right).toEqual([255, 255, 255]);
});
