import { expect, test } from '../../fixtures';
import { addLayer, box, call, colorsAt, newCanvas, start } from '../agent';

/*
 * Illustrator's Select › Same, as an agent does it: the red squares picked
 * by their fill, then moved together; the blue one stays.
 */

test('picks the things with the same fill, which then move together', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const square = (fill: string, x: number) =>
    addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill,
      placement: box(x, 0.1, 0.1, 0.2),
    });
  const red = await square('#ff0000', 0.1);
  const other = await square('#ff0000', 0.4);
  const blue = await square('#0000ff', 0.7);

  const { picked } = await call(page, 'select', {
    photoId: null,
    id: red.stepId,
    same: 'fill',
  });
  expect(picked).toEqual([red.stepId, other.stepId]);

  await call(page, 'transform', {
    photoId: null,
    ids: picked,
    to: null,
    by: [0, 0.5],
    scale: null,
    rotate: null,
  });
  // Both red ones moved down; the blue one stays.
  expect(
    await colorsAt(page, [
      [0.15, 0.7],
      [0.45, 0.7],
      [0.15, 0.2],
      [0.75, 0.2],
    ]),
  ).toEqual([
    [255, 0, 0],
    [255, 0, 0],
    [255, 255, 255],
    [0, 0, 255],
  ]);
  expect(blue.stepId).toBeTruthy();
});
