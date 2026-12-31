import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Instances, as Illustrator's symbols and Photoshop's linked smart
 * objects: a layer drawn again elsewhere, following its original, drawn
 * though the original is hidden.
 */

test('an instance follows its original, hidden or not', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId, stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.25, 0.25),
  });
  // The whole picture into the bottom right quarter: the square at (100, 100).
  await addLayer(page, 'layer:instance', {
    of: layerId,
    placement: box(0.5, 0.5, 0.5, 0.5),
  });
  const points: [number, number][] = [
    [0.1, 0.1],
    [0.55, 0.55],
  ];
  expect(await colorsAt(page, points)).toEqual([
    [255, 0, 0],
    [255, 0, 0],
  ]);
  await setValues(page, stepId as string, { fill: '#0000ff' });
  expect((await colorsAt(page, points))[1]).toEqual([0, 0, 255]);
  await call(page, 'set_hidden', {
    photoId: null,
    id: layerId,
    hidden: true,
  });
  expect(await colorsAt(page, points)).toEqual([
    [255, 255, 255],
    [0, 0, 255],
  ]);
});

test('a broken instance draws the same, and no longer follows', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId, stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.25, 0.25),
  });
  const instance = await addLayer(page, 'layer:instance', {
    of: layerId,
    placement: box(0.5, 0.5, 0.5, 0.5),
  });
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });
  const points: [number, number][] = [
    [0.1, 0.1],
    [0.55, 0.55],
  ];
  const before = await colorsAt(page, points);
  await call(page, 'layer', {
    photoId: null,
    id: instance.stepId,
    action: 'break',
    with: null,
    name: null,
  });
  expect(await colorsAt(page, points)).toEqual(before);
  // The original changed: the copy stays red.
  await setValues(page, stepId as string, { fill: '#0000ff' });
  expect((await colorsAt(page, points))[1]).toEqual([255, 0, 0]);
});

test('each instance recolors its original alone, the rest follows', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId, stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.25, 0.25),
  });
  // Two copies (Illustrator's dynamic symbols): one blue, one as it is.
  const blue = await addLayer(page, 'layer:instance', {
    of: layerId,
    placement: box(0.5, 0, 0.5, 0.5),
    overrides: [{ id: stepId, values: { fill: '#0000ff' } }],
  });
  await addLayer(page, 'layer:instance', {
    of: layerId,
    placement: box(0.5, 0.5, 0.5, 0.5),
  });
  const points: [number, number][] = [
    [0.1, 0.1],
    [0.55, 0.05],
    [0.55, 0.55],
  ];
  expect(await colorsAt(page, points)).toEqual([
    [255, 0, 0],
    [0, 0, 255],
    [255, 0, 0],
  ]);
  // The original's shape changes: the blue one follows, still blue.
  await setValues(page, stepId as string, { shape: 'ellipse' });
  // Its corner is gone.
  expect((await colorsAt(page, [[0.51, 0.01]]))[0]).toEqual([255, 255, 255]);
  expect((await colorsAt(page, [[0.56, 0.06]]))[0]).toEqual([0, 0, 255]);
  // Back to the original's color.
  await setValues(page, blue.stepId as string, { overrides: [] });
  expect((await colorsAt(page, [[0.56, 0.06]]))[0]).toEqual([255, 0, 0]);
});

test('9-slice guides keep a scaled instance’s corners their size', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  // A blue box in a 10 px red frame, 40 px across at the top left.
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.2, 0.2),
  });
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#0000ff', placement: box(0.05, 0.05, 0.1, 0.1) },
    layerId as string,
  );
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });
  // Four times as wide, lower down: the frame from x 0 to 160, y 100 to 140.
  const instance = await addLayer(page, 'layer:instance', {
    of: layerId,
    placement: box(0, 0.5, 4, 1),
  });
  // Points inside the frame's sides as it would be without 9-slice.
  const points: [number, number][] = [
    [0.1, 0.6],
    [0.725, 0.6],
    [0.025, 0.6],
    [0.775, 0.6],
  ];
  expect(await colorsAt(page, points)).toEqual([
    [255, 0, 0],
    [255, 0, 0],
    [255, 0, 0],
    [255, 0, 0],
  ]);
  await setValues(page, instance.stepId as string, { nineSlice: true });
  // The sides stay 10 px: the middle took the rest.
  expect(await colorsAt(page, points)).toEqual([
    [0, 0, 255],
    [0, 0, 255],
    [255, 0, 0],
    [255, 0, 0],
  ]);
});
