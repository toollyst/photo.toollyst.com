import { expect, test } from '../fixtures';
import { addLayer, box, colorsAt, newCanvas, setValues, start } from './agent';

/*
 * A layer moved and scaled as one picture, as Photoshop transforms a smart
 * object: what is on it keeps its own values and is drawn again at full
 * size.
 */

test('a layer scales as one picture, and back without loss', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId, stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 0.5),
  });
  // The whole layer into the bottom right quarter: the square with it.
  await setValues(page, layerId as string, {
    placement: box(0.5, 0.5, 0.5, 0.5),
  });
  const points: [number, number][] = [
    [0.1, 0.1],
    [0.6, 0.6],
    [0.9, 0.9],
  ];
  expect(await colorsAt(page, points)).toEqual([
    [255, 255, 255],
    [255, 0, 0],
    [255, 255, 255],
  ]);
  // What is on it is still the square it was.
  await setValues(page, stepId as string, { fill: '#0000ff' });
  expect((await colorsAt(page, [[0.6, 0.6]]))[0]).toEqual([0, 0, 255]);
  await setValues(page, layerId as string, { placement: box(0, 0, 1, 1) });
  expect(
    await colorsAt(page, [
      [0.1, 0.1],
      [0.6, 0.6],
    ]),
  ).toEqual([
    [0, 0, 255],
    [255, 255, 255],
  ]);
});
