import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  type Color,
  call,
  decode,
  type Exported,
  exported,
  newCanvas,
  type Point,
  setValues,
  start,
  undo,
} from './agent';

/*
 * Illustrator's brushes on a path's outline (Window › Brushes), as an
 * agent sets them (set_values with brushType and the brush… values): a
 * calligraphic nib, copies of another layer scattered along the path, a
 * layer bent along it, a layer's tiles repeated along it with corner
 * tiles, and bristles. The artwork is another layer by id, hidden or not:
 * change it and the brushed path follows. Shapes and paths as artwork stay
 * vectors in an SVG; bristles and artwork that is a picture are a picture
 * there, and so is artwork painted with a gradient, a pattern or a freeform
 * fill, bent through a mesh. Expand Appearance (path_ops "expand") bakes a brush into paths.
 */

const red = ([r, g, b]: Color) => r > 200 && g < 70 && b < 70;
const blue = ([r, g, b]: Color) => b > 200 && r < 70 && g < 70;
const green = ([r, g, b]: Color) => g > 200 && r < 70 && b < 70;
const white = ([r, g, b]: Color) => r > 230 && g > 230 && b > 230;

/** RGB at `points` of a file. */
async function colorsOf(page: Page, file: Exported, points: Point[]) {
  const { pixels } = await decode(page, file, points);
  return pixels.map((pixel) => pixel.slice(0, 3));
}

/** The finished picture's and the SVG's colors at `points`, and the SVG's markup. */
async function everyWay(page: Page, points: Point[]) {
  const png = await exported(page);
  const svg = await exported(page, { format: 'svg' });
  return {
    canvas: await colorsOf(page, png, points),
    svg: await colorsOf(page, svg, points),
    markup: svg.bytes.toString('utf8'),
  };
}

/** A white 400 × 400 canvas. */
async function canvas(page: Page) {
  await start(page);
  await newCanvas(page, 400, 400);
}

/** A hidden layer to brush with: a shape at the top left; its layer id. */
async function artwork(page: Page, values: Record<string, unknown>) {
  const { layerId, stepId } = await addLayer(page, 'layer:shape', {
    placement: box(0, 0, 0.05, 0.05),
    ...values,
  });
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });
  return { layerId: layerId as string, stepId: stepId as string };
}

/**
 * A path across the canvas at half its height, from 40 to 360 px, its
 * outline `width` % of the side (5: 20 px) in red, brushed as `values`
 * say; its step id.
 */
async function line(page: Page, values: Record<string, unknown>, width = 5) {
  const { stepId } = await addLayer(page, 'layer:path', {
    path: [
      {
        closed: false,
        points: [
          { x: 0, y: 0.5, in: null, out: null },
          { x: 1, y: 0.5, in: null, out: null },
        ],
      },
    ],
    placement: box(0.1, 0.45, 0.8, 0.1),
    strokeWidth: width,
    stroke: '#ff0000',
    ...values,
  });
  return stepId as string;
}

test('a calligraphic nib is thin along its angle and wide across it, in SVG too', async ({
  page,
}) => {
  await canvas(page);
  // A 40 px nib lying across, a fifth as thick: running across, 8 px.
  await line(
    page,
    { brushType: 'calligraphic', brushAngle: 0, brushRoundness: 20 },
    10,
  );
  const across: Point[] = [
    [0.5, 0.5],
    [0.5, 0.505],
    [0.5, 0.52],
  ];
  const flat = await everyWay(page, across);
  expect(flat.canvas.map(red)).toEqual([true, true, false]);
  expect(flat.svg.map(red)).toEqual(flat.canvas.map(red));
  expect(flat.markup).toContain('<path');
  expect(flat.markup).not.toContain('<image');
  expect(flat.canvas.map(white)[2]).toBe(true);
});

test('a scatter brush lays copies of a hidden layer, and follows it when it changes', async ({
  page,
}) => {
  await canvas(page);
  const dot = await artwork(page, { shape: 'ellipse', fill: '#0000ff' });
  // 20 px copies every 40 px: at 40, 80 … 360 px.
  await line(page, {
    brushType: 'scatter',
    brushArt: dot.layerId,
    brushSpacing: 200,
  });
  const POINTS: Point[] = [
    [0.2, 0.5],
    [0.6, 0.5],
    [0.25, 0.5],
    // The hidden original stays hidden.
    [0.025, 0.025],
  ];
  const seen = await everyWay(page, POINTS);
  expect(seen.canvas.map(blue)).toEqual([true, true, false, false]);
  expect(seen.canvas.map(white)).toEqual([false, false, true, true]);
  expect(seen.svg.map(blue)).toEqual(seen.canvas.map(blue));
  expect(seen.markup).not.toContain('<image');
  // The brush's definition is the layer: every copy turns green with it.
  await setValues(page, dot.stepId, { fill: '#00ff00' });
  const after = await everyWay(page, POINTS.slice(0, 2));
  expect(after.canvas.map(green)).toEqual([true, true]);
  expect(after.svg.map(green)).toEqual([true, true]);
});

test('an art brush bends a layer along the whole path, flipped as asked', async ({
  page,
}) => {
  await canvas(page);
  // A layer of two squares side by side: red, then blue.
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.05, 0.05),
  });
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#0000ff', placement: box(0.05, 0, 0.05, 0.05) },
    layerId as string,
  );
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });
  const id = await line(page, { brushType: 'art', brushArt: layerId });
  // Stretched over 320 px, 20 px tall: red to 200 px, blue after.
  const POINTS: Point[] = [
    [0.2, 0.5],
    [0.8, 0.5],
    // 8 px below the line, in the blue half; 20 px below, past it.
    [0.6, 0.52],
    [0.6, 0.55],
  ];
  const seen = await everyWay(page, POINTS);
  expect(seen.canvas.map(red)).toEqual([true, false, false, false]);
  expect(seen.canvas.map(blue)).toEqual([false, true, true, false]);
  expect(seen.svg.map(red)).toEqual(seen.canvas.map(red));
  expect(seen.svg.map(blue)).toEqual(seen.canvas.map(blue));
  expect(seen.markup).not.toContain('<image');
  await setValues(page, id, { brushFlipAlong: true });
  const flipped = await everyWay(page, POINTS.slice(0, 2));
  expect(flipped.canvas.map(blue)).toEqual([true, false]);
  expect(flipped.canvas.map(red)).toEqual([false, true]);
});

test('a pattern brush tiles the sides and puts its corner tile on each corner', async ({
  page,
}) => {
  await canvas(page);
  const side = await artwork(page, { shape: 'rect', fill: '#00ff00' });
  const corner = await artwork(page, { shape: 'rect', fill: '#ff0000' });
  // A square from 80 to 320 px, clockwise: every corner turns out.
  await addLayer(page, 'layer:path', {
    path: [
      {
        closed: true,
        points: [
          { x: 0, y: 0, in: null, out: null },
          { x: 1, y: 0, in: null, out: null },
          { x: 1, y: 1, in: null, out: null },
          { x: 0, y: 1, in: null, out: null },
        ],
      },
    ],
    placement: box(0.2, 0.2, 0.6, 0.6),
    fill: 'transparent',
    strokeWidth: 5,
    stroke: '#000000',
    brushType: 'pattern',
    brushArt: side.layerId,
    brushOuterCorner: corner.layerId,
  });
  const POINTS: Point[] = [
    [0.2, 0.2],
    [0.8, 0.8],
    [0.5, 0.2],
    [0.8, 0.5],
    [0.5, 0.5],
  ];
  const seen = await everyWay(page, POINTS);
  expect(seen.canvas.map(red)).toEqual([true, true, false, false, false]);
  expect(seen.canvas.map(green)).toEqual([false, false, true, true, false]);
  expect(seen.svg.map(red)).toEqual(seen.canvas.map(red));
  expect(seen.svg.map(green)).toEqual(seen.canvas.map(green));
  expect(seen.markup).not.toContain('<image');
});

test('a pattern brush with no corner tile makes its corners of the side tile', async ({
  page,
}) => {
  await canvas(page);
  const side = await artwork(page, { shape: 'rect', fill: '#00ff00' });
  // A square from 80 to 320 px, its band 20 px wide.
  const { stepId } = await addLayer(page, 'layer:path', {
    path: [
      {
        closed: true,
        points: [
          { x: 0, y: 0, in: null, out: null },
          { x: 1, y: 0, in: null, out: null },
          { x: 1, y: 1, in: null, out: null },
          { x: 0, y: 1, in: null, out: null },
        ],
      },
    ],
    placement: box(0.2, 0.2, 0.6, 0.6),
    fill: 'transparent',
    strokeWidth: 5,
    stroke: '#000000',
    brushType: 'pattern',
    brushArt: side.layerId,
    brushOuterCorner: 'auto-sliced',
  });
  // Outside the top-left corner, above the bisector: only a mitred corner
  // reaches it.
  const POINTS: Point[] = [
    [78 / 400, 74 / 400],
    [0.2, 0.2],
    [0.5, 0.2],
  ];
  const sliced = await everyWay(page, POINTS);
  expect(sliced.canvas.map(green)).toEqual([true, true, true]);
  expect(sliced.svg.map(green)).toEqual([true, true, true]);
  expect(sliced.markup).not.toContain('<image');
  await setValues(page, stepId as string, { brushOuterCorner: '' });
  const plain = await everyWay(page, POINTS);
  expect(plain.canvas.map(white)).toEqual([true, false, false]);
  await setValues(page, stepId as string, {
    brushOuterCorner: 'auto-centered',
  });
  const centered = await everyWay(page, POINTS);
  expect(centered.canvas.map(green)).toEqual([true, true, true]);
});

test('bristles paint the same each time, and are a picture in an SVG', async ({
  page,
}) => {
  await canvas(page);
  await line(
    page,
    {
      brushType: 'bristle',
      brushPaint: 100,
      brushDensity: 100,
      brushThickness: 100,
    },
    5,
  );
  // Five places along the line, each a column of pixels across it.
  const xs = [0.2, 0.35, 0.5, 0.65, 0.8];
  const ys = [0.49, 0.495, 0.5, 0.505, 0.51];
  const ACROSS: Point[] = xs.flatMap((x) => ys.map((y): Point => [x, y]));
  const first = await exported(page);
  const again = await exported(page);
  expect(again.base64).toBe(first.base64);
  const colors = await colorsOf(page, first, [...ACROSS, [0.5, 0.6]]);
  // Paint across the line at each place; none well away from it.
  xs.forEach((x, i) => {
    const column = colors.slice(i * ys.length, (i + 1) * ys.length);
    expect(
      column.some((each) => !white(each)),
      `at ${x}`,
    ).toBe(true);
  });
  expect(white(colors[colors.length - 1])).toBe(true);
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).toContain('<image');
});

test('a picture as artwork is bent through a mesh; an SVG keeps it a picture', async ({
  page,
}) => {
  await canvas(page);
  // Text in a device font draws as a picture.
  const { layerId } = await addLayer(page, 'layer:text', {
    text: 'IIIIIIII',
    color: '#0000ff',
    font: 'sans',
  });
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });
  await line(page, { brushType: 'art', brushArt: layerId }, 10);
  const ALONG: Point[] = Array.from({ length: 33 }, (_, i) => [
    0.1 + i * 0.025,
    0.5,
  ]);
  const colors = await colorsOf(page, await exported(page), ALONG);
  expect(colors.some(blue)).toBe(true);
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).toContain('<image');
});

test('artwork painted with a gradient bends with its gradient, a picture in an SVG', async ({
  page,
}) => {
  await canvas(page);
  // A rectangle red at its left, blue at its right.
  const { layerId } = await artwork(page, {
    shape: 'rect',
    fillStyle: 'gradient',
    fill: '#ff0000',
    fillEnd: '#0000ff',
    fillAngle: 0,
    placement: box(0, 0, 0.1, 0.05),
  });
  await line(page, { brushType: 'art', brushArt: layerId });
  // Over 320 px: red at the start, blue at the end, both in the middle.
  const [start, middle, end] = await colorsOf(page, await exported(page), [
    [0.12, 0.5],
    [0.5, 0.5],
    [0.88, 0.5],
  ]);
  expect(start[0] > 200 && start[2] < 60, `${start}`).toBe(true);
  expect(end[2] > 200 && end[0] < 60, `${end}`).toBe(true);
  expect(middle[0] > 60 && middle[2] > 60, `${middle}`).toBe(true);
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).toContain('<image');
});

test('Expand Appearance bakes the copies into paths that draw the same, one undo', async ({
  page,
}) => {
  await canvas(page);
  const dot = await artwork(page, { shape: 'ellipse', fill: '#0000ff' });
  const id = await line(page, {
    brushType: 'scatter',
    brushArt: dot.layerId,
    brushSpacing: 200,
  });
  const POINTS: Point[] = [
    [0.2, 0.5],
    [0.25, 0.5],
  ];
  const live = await everyWay(page, POINTS);
  const made = await call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId: id,
    action: 'expand',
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
  expect(made).toMatchObject({ changed: true, did: 'Expand appearance' });
  // Nine copies, from 40 to 360 px, the open line gone.
  expect(made.stepIds).toHaveLength(9);
  const baked = await everyWay(page, POINTS);
  expect(baked.canvas.map(blue)).toEqual(live.canvas.map(blue));
  expect(baked.svg.map(blue)).toEqual(live.svg.map(blue));
  // The copies no longer follow the artwork.
  await setValues(page, dot.stepId, { fill: '#00ff00' });
  expect((await everyWay(page, POINTS)).canvas.map(blue)).toEqual([
    true,
    false,
  ]);
  await undo(page);
  await undo(page);
  const back = await everyWay(page, POINTS);
  expect(back.canvas.map(blue)).toEqual(live.canvas.map(blue));
});
