import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  photoOf,
  start,
} from '../agent';

/*
 * Photoshop's Stroke Path: a brush drawn along a shape's outline, the
 * shape itself hidden, as strokes on a paint layer.
 */

test('a brush is drawn along a hidden shape’s outline', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // A square kept as a path to stroke, hidden: 100–300 px.
  const { stepId } = (await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.25, 0.25, 0.5, 0.5),
  })) as { stepId: string };
  await call(page, 'set_hidden', { photoId: null, id: stepId, hidden: true });
  const painted = await call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: { hardness: 100 },
    vector: null,
    along: { ids: [stepId] },
    strokes: [
      {
        points: [0, 0],
        size: 3,
        color: '#ff0000',
        erase: null,
        pressure: null,
      },
    ],
  });
  expect(painted.stepId).toEqual(expect.any(String));
  const [left, top, middle, outside] = await colorsAt(page, [
    [0.25, 0.5],
    [0.5, 0.25],
    [0.5, 0.5],
    [0.1, 0.1],
  ]);
  expect(near(left, [255, 0, 0], 20), `${left}`).toBe(true);
  expect(near(top, [255, 0, 0], 20), `${top}`).toBe(true);
  expect(near(middle, [255, 255, 255]), `${middle}`).toBe(true);
  expect(near(outside, [255, 255, 255]), `${outside}`).toBe(true);
  const read = JSON.stringify(await photoOf(page, null, 'layers'));
  expect(read).toContain('layer:paint');
});
