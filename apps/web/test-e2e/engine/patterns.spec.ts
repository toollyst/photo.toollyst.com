import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  setValues,
  start,
} from './agent';

/*
 * Patterns, as Photoshop draws them: a pattern fill layer repeating a
 * built-in tile (moved by its shift), a pattern overlay on a layer's
 * content, and a selection defined as a pattern.
 */

test('a pattern fill repeats its tile, and its shift moves it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  // Checkerboard 100 px a repeat: 50 px squares, the color top right.
  const { stepId } = await addLayer(page, 'layer:pattern', {
    pattern: 'checker',
    color: '#000000',
    background: '#ffffff',
    size: 50,
  });
  const row = [
    [0.125, 0.125],
    [0.375, 0.125],
    [0.625, 0.125],
    [0.875, 0.125],
  ] as [number, number][];
  expect(await colorsAt(page, row)).toEqual([
    [255, 255, 255],
    [0, 0, 0],
    [255, 255, 255],
    [0, 0, 0],
  ]);
  await setValues(page, stepId as string, { offsetX: 50 });
  expect((await colorsAt(page, row))[0]).toEqual([0, 0, 0]);
});

test('a pattern overlay paints a layer’s content only', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0, 0, 1, 0.5),
  });
  // Stripes 40 px a repeat: the color in the top 20 px of each.
  await setValues(page, layerId as string, {
    stylePattern: true,
    stylePatternName: 'stripes',
    stylePatternColor: '#ff0000',
    stylePatternSize: 20,
  });
  const [stripe, between, outside] = await colorsAt(page, [
    [0.5, 10 / 200],
    [0.5, 30 / 200],
    [0.5, 0.75],
  ]);
  expect(stripe).toEqual([255, 0, 0]);
  expect(between).toEqual([0, 0, 255]);
  expect(outside).toEqual([255, 255, 255]);
});

test('a selection defined as a pattern repeats across a new pattern fill', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.25, 0.25),
  });
  // The top left 100 px: red in its top left quarter.
  await call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [0, 0, 0.5, 0.5],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });
  const { stepId } = await call(page, 'define_pattern', {
    photoId: null,
    from: null,
    into: null,
  });
  expect(stepId).toEqual(expect.any(String));
  const [repeated, white] = await colorsAt(page, [
    [0.625, 0.625],
    [0.875, 0.125],
  ]);
  expect(repeated).toEqual([255, 0, 0]);
  expect(white).toEqual([255, 255, 255]);
});

test('the pattern stamp paints a pattern in the stroke’s shape', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  // A band 80 px tall across the middle; stripes 40 px a repeat.
  await call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: { hardness: 100, pattern: 'stripes', patternSize: 20 },
    strokes: [
      {
        points: [0, 0.5, 1, 0.5],
        size: 40,
        color: '#ff0000',
        erase: null,
        pressure: null,
      },
    ],
  });
  const [stripe, between, outside] = await colorsAt(page, [
    [0.5, 90 / 200],
    [0.5, 110 / 200],
    [0.5, 0.1],
  ]);
  expect(stripe).toEqual([255, 0, 0]);
  expect(between).toEqual([255, 255, 255]);
  expect(outside).toEqual([255, 255, 255]);
});

test('a pattern fill without its picture is said to fail, by get_photo', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 100, 100, '#ffffff');
  const { stepId } = await addLayer(page, 'layer:pattern', {
    pattern: 'image',
  });
  // Drawn: the step hands the picture on.
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([255, 255, 255]);
  const { failed } = await call(page, 'get_photo', {
    photoId: null,
    detail: null,
  });
  expect(failed).toEqual([{ stepId, error: 'This pattern has no picture.' }]);
});
