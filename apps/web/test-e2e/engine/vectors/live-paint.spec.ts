import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  type Color,
  call,
  colorsAt,
  decode,
  exported,
  newCanvas,
  type Point,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Illustrator's Live Paint, as an agent does it: shapes made one Live Paint
 * (combine_shapes live_paint), its faces filled and its edges stroked or
 * hidden with the bucket (path_ops paint_face, paint_edge), gaps closed
 * (set_values gap), Expand and Release. The canvas, the SVG and the PDF
 * draw the same faces, as vectors.
 */

const red = ([r, g, b]: Color) => r > 200 && g < 60 && b < 60;
const green = ([r, g, b]: Color) => g > 200 && r < 60 && b < 60;
const blue = ([r, g, b]: Color) => b > 200 && r < 60 && g < 60;
const black = ([r, g, b]: Color) => r < 60 && g < 60 && b < 60;
const white = ([r, g, b]: Color) => r > 230 && g > 230 && b > 230;

/** A corner point, as a path takes it: no handles. */
const at = (x: number, y: number) => ({ x, y, in: null, out: null });

/** The bucket: path_ops on a Live Paint. */
const bucket = (page: Page, stepId: string, more: Record<string, unknown>) =>
  call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId,
    distance: null,
    join: null,
    tolerance: null,
    columns: null,
    rows: null,
    highlight: null,
    at: null,
    color: null,
    width: null,
    ...more,
  });

/** The SVG's colors at `points`, and its markup. */
async function svgAt(page: Page, points: Point[]) {
  const file = await exported(page, { format: 'svg' });
  const { pixels } = await decode(page, file, points);
  return {
    colors: pixels.map((pixel) => pixel.slice(0, 3)),
    markup: file.bytes.toString('utf8'),
  };
}

test('Make Live Paint fills each face as the shapes over it were, the SVG and PDF too', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const under = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.5, 0.5),
  });
  const over = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.4, 0.4, 0.5, 0.5),
  });
  const made = await call(page, 'combine_shapes', {
    photoId: null,
    ids: [under.stepId, over.stepId],
    op: 'live_paint',
  });
  const id = made.stepId as string;
  const POINTS: Point[] = [
    [0.2, 0.2],
    [0.55, 0.55],
    [0.75, 0.75],
    [0.05, 0.05],
  ];
  const [alone, both, ellipse, outside] = await colorsAt(page, POINTS);
  expect(red(alone)).toBe(true);
  // Where they overlap, the one on top.
  expect(blue(both)).toBe(true);
  expect(blue(ellipse)).toBe(true);
  expect(white(outside)).toBe(true);

  // The bucket on the overlap: that face alone.
  await bucket(page, id, {
    action: 'paint_face',
    at: { x: 0.55, y: 0.55 },
    color: '#00ff00',
  });
  const painted = await colorsAt(page, POINTS);
  expect(red(painted[0])).toBe(true);
  expect(green(painted[1])).toBe(true);
  expect(blue(painted[2])).toBe(true);
  const svg = await svgAt(page, POINTS);
  expect(red(svg.colors[0])).toBe(true);
  expect(green(svg.colors[1])).toBe(true);
  expect(blue(svg.colors[2])).toBe(true);
  expect(svg.markup).toContain('<path');
  expect(svg.markup).not.toContain('<image');
  const pdf = (await exported(page, { format: 'pdf' })).bytes.toString(
    'latin1',
  );
  expect(pdf).toContain('q 0 1 0 rg');
  expect(pdf).toContain('q 1 0 0 rg');

  // An empty face shows what is under it.
  await bucket(page, id, {
    action: 'paint_face',
    at: { x: 0.55, y: 0.55 },
    color: null,
  });
  expect(white((await colorsAt(page, [[0.55, 0.55]]))[0])).toBe(true);
});

/** A square cut in two by a line that runs past it, as a Live Paint; its id. */
async function halves(page: Page) {
  await start(page);
  await newCanvas(page, 400, 400);
  const { stepId } = await addLayer(page, 'layer:live-paint', {
    path: [
      { closed: true, points: [at(0, 0), at(1, 0), at(1, 1), at(0, 1)] },
      { closed: false, points: [at(0.5, -0.2), at(0.5, 1.2)] },
    ],
    placement: box(0.25, 0.25, 0.5, 0.5),
    fills: [],
    edges: [],
    edgeWidth: 1,
    edgeColor: '#000000',
  });
  return stepId as string;
}

test('the bucket fills faces and strokes or hides edges; the colors stay as the paths move', async ({
  page,
}) => {
  const id = await halves(page);
  await bucket(page, id, {
    action: 'paint_face',
    at: { x: 0.375, y: 0.5 },
    color: '#ff0000',
  });
  await bucket(page, id, {
    action: 'paint_face',
    at: { x: 0.625, y: 0.5 },
    color: '#00ff00',
  });
  const POINTS: Point[] = [
    [0.375, 0.5],
    [0.625, 0.5],
    [0.5, 0.5],
    [0.25, 0.5],
    [0.75, 0.5],
  ];
  const before = await colorsAt(page, POINTS);
  expect(red(before[0])).toBe(true);
  expect(green(before[1])).toBe(true);
  // Every edge black, 1% (4 px) wide.
  expect(black(before[2])).toBe(true);
  expect(black(before[3])).toBe(true);
  expect(black(before[4])).toBe(true);

  // The line between the halves hidden, the right side blue and wider.
  await bucket(page, id, {
    action: 'paint_edge',
    at: { x: 0.5, y: 0.5 },
    width: 0,
  });
  await bucket(page, id, {
    action: 'paint_edge',
    at: { x: 0.75, y: 0.4 },
    color: '#0000ff',
    width: 2,
  });
  const after = await colorsAt(page, POINTS);
  expect(black(after[2])).toBe(false);
  expect(black(after[3])).toBe(true);
  expect(blue(after[4])).toBe(true);
  const svg = await svgAt(page, POINTS);
  expect(red(svg.colors[0])).toBe(true);
  expect(green(svg.colors[1])).toBe(true);
  expect(black(svg.colors[2])).toBe(false);
  expect(blue(svg.colors[4])).toBe(true);

  // The line moved right: each half keeps its color.
  await setValues(page, id, {
    path: [
      { closed: true, points: [at(0, 0), at(1, 0), at(1, 1), at(0, 1)] },
      { closed: false, points: [at(0.7, -0.2), at(0.7, 1.2)] },
    ],
  });
  const moved = await colorsAt(page, [
    [0.45, 0.5],
    [0.7, 0.5],
  ]);
  expect(red(moved[0])).toBe(true);
  expect(green(moved[1])).toBe(true);
});

test('gap options close a face its paths nearly close', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 400);
  // A square's outline, its last side stopping short: 11 px from the start.
  const { stepId } = await addLayer(page, 'layer:live-paint', {
    path: [
      {
        closed: false,
        points: [at(0.04, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0.04)],
      },
    ],
    placement: box(0.25, 0.25, 0.5, 0.5),
    fills: [],
    edges: [],
    gap: 0,
  });
  const id = stepId as string;
  const open = await bucket(page, id, {
    action: 'paint_face',
    at: { x: 0.5, y: 0.5 },
    color: '#ff0000',
  });
  expect(open.changed).toBe(false);
  // A large gap: 2% of 400 px is 8, too short. 3% will do.
  await setValues(page, id, { gap: 3 });
  await bucket(page, id, {
    action: 'paint_face',
    at: { x: 0.5, y: 0.5 },
    color: '#ff0000',
  });
  expect(red((await colorsAt(page, [[0.5, 0.5]]))[0])).toBe(true);
});

test('Expand makes each painted face and stroked edge a path; Release gives the paths back', async ({
  page,
}) => {
  const id = await halves(page);
  await bucket(page, id, {
    action: 'paint_face',
    at: { x: 0.375, y: 0.5 },
    color: '#ff0000',
  });
  const POINTS: Point[] = [
    [0.375, 0.5],
    [0.625, 0.5],
    [0.25, 0.5],
  ];
  const before = await colorsAt(page, POINTS);
  const expanded = await bucket(page, id, { action: 'expand' });
  // One face; the square's two sides, the line inside and its two ends.
  expect(expanded.stepIds).toHaveLength(6);
  const after = await colorsAt(page, POINTS);
  expect(red(after[0])).toBe(true);
  expect(white(after[1])).toBe(true);
  expect(black(after[2])).toBe(true);
  after.forEach((color, i) => {
    expect(color.every((c, k) => Math.abs(c - before[i][k]) < 8)).toBe(true);
  });

  await undo(page);
  const released = await bucket(page, id, { action: 'release' });
  expect(released.stepIds).toHaveLength(2);
  const [face, side] = await colorsAt(page, [
    [0.375, 0.5],
    [0.25, 0.5],
  ]);
  // Outlined, not filled.
  expect(white(face)).toBe(true);
  expect(black(side)).toBe(true);
});
