import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  newCanvas,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * Patterns, as Photoshop draws them: a pattern fill layer repeating a
 * built-in tile (moved by its shift), a pattern overlay on a layer's
 * content, a selection defined as a pattern; and Illustrator's pattern
 * swatch as a shape's fill.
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
  // Told once the photo's own run has come to it.
  await expect
    .poll(async () => {
      const read = { photoId: null, detail: null };
      return (await call(page, 'get_photo', read)).failed;
    })
    .toEqual([{ stepId, error: 'This pattern has no picture.' }]);
});

test('a shape fills with a pattern, and goes into SVG as a picture', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  // Stripes 40 px a repeat from the box's corner: red in the top 20 px.
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    fillStyle: 'pattern',
    fillPattern: 'stripes',
    fillPatternSize: 20,
    placement: box(0, 0, 1, 0.5),
  });
  const points = [
    [0.5, 10 / 200],
    [0.5, 30 / 200],
    [0.5, 0.75],
  ] as [number, number][];
  expect(await colorsAt(page, points)).toEqual([
    [255, 0, 0],
    [255, 255, 255],
    [255, 255, 255],
  ]);
  await setValues(page, stepId as string, {
    fillPatternBackground: '#0000ff',
  });
  expect((await colorsAt(page, points))[1]).toEqual([0, 0, 255]);
  const svg = (await exported(page, { format: 'svg' })).bytes.toString('utf8');
  expect(svg.match(/<image /g)).toHaveLength(1);
  expect(svg).not.toContain('fill="#ff0000"');
});

test('Make Pattern keeps artwork as a swatch that shapes fill with, as a grid or bricks', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const motif = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.1, 0.1),
  });
  const pattern = (action: 'set' | 'apply', args: Record<string, unknown>) =>
    call(page, 'swatches', {
      photoId: null,
      kind: 'pattern',
      action,
      id: null,
      name: null,
      swatch: null,
      style: null,
      pattern: null,
      ...args,
    });
  const { id: swatch } = await pattern('set', {
    to: { layers: [motif.stepId] },
  });
  expect(swatch).toEqual(expect.any(String));
  const target = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  // The art 40 px wide in an 80 px cell, from the box's corner (100, 100).
  await pattern('apply', {
    id: swatch,
    to: { layers: [target.stepId] },
    pattern: { size: 10, gapX: 100, gapY: 100 },
  });
  const at = (x: number, y: number) => [x / 400, y / 400] as [number, number];
  expect(
    await colorsAt(page, [at(140, 140), at(180, 140), at(20, 20)]),
  ).toEqual([
    [255, 0, 0],
    [255, 255, 255],
    // The artwork stays where it was.
    [255, 0, 0],
  ]);
  // Bricks by row: the second row moved along half a cell.
  await pattern('apply', {
    id: swatch,
    to: { layers: [target.stepId] },
    pattern: { tile: 'brick-row' },
  });
  expect(await colorsAt(page, [at(180, 220), at(140, 220)])).toEqual([
    [255, 0, 0],
    [255, 255, 255],
  ]);
});

test('a picture makes a pattern swatch too: shapes fill with its pixels', async ({
  page,
}) => {
  await start(page);
  const red = await newCanvas(page, 40, 40, '#ff0000', 'red');
  await newCanvas(page, 400, 400, '#ffffff');
  const motif = await addLayer(page, 'layer:image', {
    photos: [red],
    fit: 'stretch',
    placement: box(0, 0, 0.1, 0.1),
  });
  const pattern = (action: 'set' | 'apply', args: Record<string, unknown>) =>
    call(page, 'swatches', {
      photoId: null,
      kind: 'pattern',
      action,
      id: null,
      name: null,
      swatch: null,
      style: null,
      pattern: null,
      ...args,
    });
  const { id: swatch } = await pattern('set', {
    to: { layers: [motif.stepId] },
  });
  const target = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  await pattern('apply', {
    id: swatch,
    to: { layers: [target.stepId] },
    pattern: { size: 10, gapX: 100, gapY: 100 },
  });
  const at = (x: number, y: number) => [x / 400, y / 400] as [number, number];
  const [inside, between] = await colorsAt(page, [at(120, 120), at(160, 160)]);
  expect(inside[0]).toBeGreaterThan(220);
  expect(inside[1]).toBeLessThan(40);
  expect(between).toEqual([255, 255, 255]);
});

test('a picture fills shapes as their pattern straight, no layer holding it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // A blue picture, as a data: address.
  const picture = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(20, 20);
    const context = canvas.getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    context.fillStyle = '#0000ff';
    context.fillRect(0, 0, 20, 20);
    const bytes = new Uint8Array(
      await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer(),
    );
    return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
  });
  const target = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  const count = async () => ((await photoOf(page)).layers as unknown[]).length;
  const before = await count();
  await call(page, 'swatches', {
    photoId: null,
    kind: 'pattern',
    action: 'apply',
    id: null,
    name: null,
    swatch: null,
    style: null,
    to: { layers: [target.stepId] },
    // The picture 40 px wide in an 80 px cell, from the box's corner.
    pattern: { picture, size: 10, gapX: 100, gapY: 100 },
  });
  const at = (x: number, y: number) => [x / 400, y / 400] as [number, number];
  expect(await colorsAt(page, [at(120, 120), at(160, 160)])).toEqual([
    [0, 0, 255],
    [255, 255, 255],
  ]);
  // No layer was added to hold it.
  expect(await count()).toBe(before);
});
