import type { Page } from '@playwright/test';

import { expect, stubPaper, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  exported,
  near,
  newCanvas,
  type Point,
  photoOf,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Illustrator's strokes and Object › Path, as an agent does them: a line's
 * ends and arrowheads, corners, the outline's place and its own dashes,
 * drawn the same on the canvas, in SVG and in a vector PDF; then outline
 * stroke, offset, smooth and the Pathfinder's pieces (path_ops,
 * combine_shapes), each one undo.
 */

/** A white 400 × 400 canvas. */
async function canvas(page: Page) {
  await start(page);
  await newCanvas(page, 400, 400);
}

const red = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
const green = ([r, g, b]: number[]) => g > 150 && r < 90 && b < 90;
const blue = ([r, g, b]: number[]) => r < 60 && g < 60 && b > 200;
const white = ([r, g, b]: number[]) => r > 230 && g > 230 && b > 230;

/**
 * A red line across the middle, from 0.25 to 0.75 (100 to 300 px), 20 px
 * wide (5% of the shorter side); its step id.
 */
async function line(page: Page, values: Record<string, unknown> = {}) {
  const data = await addLayer(page, 'layer:shape', {
    shape: 'line',
    stroke: '#ff0000',
    strokeWidth: 5,
    placement: box(0.25, 0.45, 0.5, 0.1),
    ...values,
  });
  return data.stepId as string;
}

/**
 * A green square (100 to 300 px) with a red outline 20 px wide; its step
 * id.
 */
async function framed(page: Page, values: Record<string, unknown> = {}) {
  const data = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00ff00',
    stroke: '#ff0000',
    strokeWidth: 5,
    placement: box(0.25, 0.25, 0.5, 0.5),
    ...values,
  });
  return data.stepId as string;
}

const setValues = (page: Page, stepId: string, values: object) =>
  call(page, 'set_values', { photoId: null, stepId, values, props: null });

/** The SVG an agent gets: its markup and its colors at `points`. */
async function svgAt(page: Page, points: Point[]) {
  const file = await exported(page, { format: 'svg' });
  const { pixels } = await decode(page, file, points);
  return {
    text: file.bytes.toString('utf8'),
    colors: pixels.map((pixel) => pixel.slice(0, 3)),
  };
}

/** The vector PDF an agent gets, one character a byte. */
async function pdfOf(page: Page) {
  const file = await exported(page, { format: 'pdf' });
  expect(file.mimeType).toBe('application/pdf');
  return file.bytes.toString('latin1');
}

test('a line’s ends: flat stops at its end, square reaches past it, an arrowhead past that', async ({
  page,
}) => {
  await canvas(page);
  const id = await line(page, { cap: 'butt' });
  const ENDS: Point[] = [
    [0.5, 0.5],
    // 8 px past the end (a square end reaches 10 px), and 40 px past it.
    [0.77, 0.5],
    [0.85, 0.5],
  ];
  const [middle, past, far] = await colorsAt(page, ENDS);
  expect(red(middle)).toBe(true);
  expect(white(past)).toBe(true);
  expect(white(far)).toBe(true);

  await setValues(page, id, { cap: 'square' });
  const squared = await colorsAt(page, ENDS);
  expect(red(squared[1])).toBe(true);
  expect(white(squared[2])).toBe(true);
  const svg = await svgAt(page, ENDS);
  expect(svg.text).toContain('stroke-linecap="square"');
  expect(red(svg.colors[1])).toBe(true);
  expect(await pdfOf(page)).toContain(' 2 J ');

  // A triangle 60 px long (3 widths), its base on the end.
  await setValues(page, id, { cap: 'butt', arrowEnd: 'triangle' });
  const arrowed = await colorsAt(page, ENDS);
  expect(red(arrowed[1])).toBe(true);
  expect(red(arrowed[2])).toBe(true);
  // The other end has none.
  const [first] = await colorsAt(page, [[0.225, 0.5]]);
  expect(white(first)).toBe(true);
  const arrowSvg = await svgAt(page, ENDS);
  expect(red(arrowSvg.colors[2])).toBe(true);
});

test('corners: sharp reaches the corner, round and beveled cut it, the same in SVG and PDF', async ({
  page,
}) => {
  await canvas(page);
  const id = await framed(page, { join: 'miter' });
  // 8 px out from the square's corner along both sides: inside a sharp
  // corner (out to 10 px), outside a round one (radius 10 px).
  const CORNER: Point[] = [[0.23, 0.23]];
  expect(red((await colorsAt(page, CORNER))[0])).toBe(true);
  const sharp = await svgAt(page, CORNER);
  expect(sharp.text).toContain('stroke-linejoin="miter"');
  expect(sharp.text).toContain('stroke-miterlimit="10"');
  expect(red(sharp.colors[0])).toBe(true);
  expect(await pdfOf(page)).toContain(' 0 j 10 M ');

  await setValues(page, id, { join: 'round' });
  expect(white((await colorsAt(page, CORNER))[0])).toBe(true);
  expect(white((await svgAt(page, CORNER)).colors[0])).toBe(true);

  await setValues(page, id, { join: 'bevel' });
  expect(white((await colorsAt(page, CORNER))[0])).toBe(true);
  expect(await pdfOf(page)).toContain(' 2 j ');
});

test('the outline sits on the edge, inside it or outside it', async ({
  page,
}) => {
  await canvas(page);
  const id = await framed(page);
  // 4 px outside the left edge, and 4 px inside it.
  const EDGE: Point[] = [
    [0.24, 0.5],
    [0.26, 0.5],
  ];
  const centered = await colorsAt(page, EDGE);
  expect(red(centered[0])).toBe(true);
  expect(red(centered[1])).toBe(true);

  await setValues(page, id, { strokeAlign: 'inside' });
  const inside = await colorsAt(page, EDGE);
  expect(white(inside[0])).toBe(true);
  expect(red(inside[1])).toBe(true);
  const inSvg = await svgAt(page, EDGE);
  expect(white(inSvg.colors[0])).toBe(true);
  expect(red(inSvg.colors[1])).toBe(true);

  await setValues(page, id, { strokeAlign: 'outside' });
  const outside = await colorsAt(page, EDGE);
  expect(red(outside[0])).toBe(true);
  expect(green(outside[1])).toBe(true);
  const outSvg = await svgAt(page, EDGE);
  expect(red(outSvg.colors[0])).toBe(true);
  expect(green(outSvg.colors[1])).toBe(true);
  // The PDF keeps it outside with a mask of the shape.
  expect(await pdfOf(page)).toContain('/S /Luminosity');
});

test('a dash pattern of its own: lengths in % of the shorter side', async ({
  page,
}) => {
  await canvas(page);
  // 20 px on, 20 px off, from the start.
  await line(page, { cap: 'butt', dash: 'custom', dash1: 5, gap1: 5 });
  const ALONG: Point[] = [
    [0.275, 0.5],
    [0.325, 0.5],
    [0.375, 0.5],
  ];
  const [on, off, again] = await colorsAt(page, ALONG);
  expect(red(on)).toBe(true);
  expect(white(off)).toBe(true);
  expect(red(again)).toBe(true);
  const svg = await svgAt(page, ALONG);
  expect(svg.text).toContain('stroke-dasharray="20 20"');
  expect(white(svg.colors[1])).toBe(true);
  expect(await pdfOf(page)).toContain('[20 20] 0 d');
});

test('dashes aligned to corners: a dash on every corner, drawn the same in SVG and PDF', async ({
  page,
}) => {
  await canvas(page);
  // 12 px on, 32 off: a 200 px side isn't a whole number of patterns.
  const square = await framed(page, {
    cap: 'butt',
    dash: 'custom',
    dash1: 3,
    gap1: 8,
  });
  // Just outside each corner, on the outline.
  const CORNERS: Point[] = [
    [0.245, 0.245],
    [0.755, 0.245],
    [0.755, 0.755],
    [0.245, 0.755],
  ];
  const before = await colorsAt(page, CORNERS);
  expect(before.some(white)).toBe(true);
  await setValues(page, square, { dashAlign: true });
  expect((await colorsAt(page, CORNERS)).every(red)).toBe(true);
  const svg = await svgAt(page, CORNERS);
  expect(svg.text).not.toContain('stroke-dasharray');
  expect(svg.colors.every(red)).toBe(true);
  expect(await pdfOf(page)).not.toMatch(/\[[\d. ]+\] 0 d/);
});

test('a radial fill’s focal point: its first color off the middle, the same in SVG', async ({
  page,
}) => {
  await canvas(page);
  const square = await framed(page, {
    strokeWidth: 0,
    fillStyle: 'radial',
    fill: '#ff0000',
    fillEnd: '#0000ff',
  });
  // Inside the square: near its right edge and near its left.
  const SIDES: Point[] = [
    [0.7, 0.5],
    [0.3, 0.5],
  ];
  const [right, left] = await colorsAt(page, SIDES);
  expect(blue(right) || !red(right)).toBe(true);
  await setValues(page, square, { fillFocusX: 90 });
  const [nearFocus, far] = await colorsAt(page, SIDES);
  expect(nearFocus[0]).toBeGreaterThan(right[0] + 60);
  expect(far[2]).toBeGreaterThanOrEqual(left[2]);
  const svg = await svgAt(page, SIDES);
  expect(svg.text).toContain('fx="0.9"');
  expect(Math.abs(svg.colors[0][0] - nearFocus[0])).toBeLessThan(40);
});

test('a freeform gradient: each color where it is put, blended between; a picture in SVG', async ({
  page,
}) => {
  await canvas(page);
  await framed(page, {
    strokeWidth: 0,
    fillStyle: 'freeform',
    fillPoints: [
      { x: 0.1, y: 0.1, color: '#ff0000', spread: 40 },
      { x: 0.9, y: 0.1, color: '#00ff00', spread: 40 },
      { x: 0.5, y: 0.9, color: '#0000ff', spread: 40 },
    ],
  });
  // The square is 100 to 300 px: the three points, inside it.
  const POINTS: Point[] = [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.73],
  ];
  const [r, g, b] = await colorsAt(page, POINTS);
  expect(red(r)).toBe(true);
  expect(green(g)).toBe(true);
  expect(blue(b)).toBe(true);
  const svg = await svgAt(page, POINTS);
  expect(svg.text).toContain('<image');
  expect(red(svg.colors[0])).toBe(true);
  expect(blue(svg.colors[2])).toBe(true);
});

test('a freeform gradient in Lines mode colors all along its line', async ({
  page,
}) => {
  await canvas(page);
  await framed(page, {
    strokeWidth: 0,
    fillStyle: 'freeform',
    fillPoints: [
      { x: 0.05, y: 0.2, color: '#ff0000', spread: 15, line: 0 },
      { x: 0.95, y: 0.2, color: '#ff0000', spread: 15, line: 0 },
      { x: 0.5, y: 0.5, color: '#0000ff', spread: 15 },
    ],
  });
  // The middle of the line, nearer the blue point than either end: red,
  // as the line is; below it, blue.
  const [onLine, under] = await colorsAt(page, [
    [0.5, 0.34],
    [0.5, 0.6],
  ]);
  expect(red(onLine)).toBe(true);
  expect(blue(under)).toBe(true);
});

test('Create Trim Marks: cut marks round a layer, or everything, as a path', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff');
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  const marks = await pathOps(page, red.stepId as string, 'trim_marks');
  const id = marks.stepId as string;
  const read = await call(page, 'get_photo', { photoId: null, detail: id });
  const text = JSON.stringify(read);
  expect(read).toMatchObject({
    toolId: 'layer:path',
    values: { stroke: '#000000' },
  });
  // Two open lines a corner.
  expect(text.match(/"closed":false/g)).toHaveLength(8);
  // Japanese marks round everything drawn: three a corner, two a side.
  const japanese = await pathOps(page, '', 'trim_marks', {
    stepId: null,
    japanese: true,
  });
  const doubled = JSON.stringify(
    await call(page, 'get_photo', {
      photoId: null,
      detail: japanese.stepId as string,
    }),
  );
  expect(doubled.match(/"closed":false/g)).toHaveLength(20);
});

const pathOps = (
  page: Page,
  stepId: string,
  action: string,
  more: Record<string, unknown> = {},
) =>
  call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId,
    action,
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

test('a gradient on the outline: within it, along it and across it, the same in SVG', async ({
  page,
}) => {
  await canvas(page);
  const gradient = { strokeGradientEnd: '#0000ff', strokeGradientAngle: 0 };
  // Within: across the square, red on its left side, blue on its right.
  const square = await framed(page, { ...gradient, strokeGradient: 'within' });
  const SIDES: Point[] = [
    [0.25, 0.5],
    [0.75, 0.5],
  ];
  const [left, right] = await colorsAt(page, SIDES);
  expect(red(left)).toBe(true);
  expect(blue(right)).toBe(true);
  await call(page, 'remove', { photoId: null, id: square });
  // Along the line: red at its start, blue at its end.
  const id = await line(page, {
    ...gradient,
    cap: 'butt',
    strokeGradient: 'along',
  });
  const ENDS: Point[] = [
    [0.27, 0.5],
    [0.73, 0.5],
  ];
  const [start, end] = await colorsAt(page, ENDS);
  expect(red(start)).toBe(true);
  expect(blue(end)).toBe(true);
  const along = await svgAt(page, ENDS);
  expect(red(along.colors[0])).toBe(true);
  expect(blue(along.colors[1])).toBe(true);
  // Across it: red on its left as it runs (the top), blue on its right.
  await setValues(page, id, { strokeGradient: 'across' });
  const EDGES: Point[] = [
    [0.5, 0.48],
    [0.5, 0.52],
  ];
  const [top, bottom] = await colorsAt(page, EDGES);
  expect(red(top)).toBe(true);
  expect(blue(bottom)).toBe(true);
  const across = await svgAt(page, EDGES);
  expect(red(across.colors[0])).toBe(true);
  expect(blue(across.colors[1])).toBe(true);
});

test('Outline stroke makes a line and its arrowhead one filled path that looks the same', async ({
  page,
}) => {
  await stubPaper(page);
  await canvas(page);
  const id = await line(page, { cap: 'butt', arrowEnd: 'triangle' });
  const POINTS: Point[] = [
    [0.5, 0.5],
    [0.85, 0.5],
    [0.5, 0.56],
  ];
  const before = await colorsAt(page, POINTS);
  const made = await pathOps(page, id, 'outline_stroke');
  expect(made).toMatchObject({ changed: true, did: 'Outline stroke' });
  const listed = textOf((await photoOf(page)).layers);
  expect(listed).not.toContain('layer:shape');
  expect(listed).toContain('layer:path');
  const after = await colorsAt(page, POINTS);
  expect(red(after[0])).toBe(red(before[0]));
  expect(red(after[1])).toBe(true);
  expect(white(after[2])).toBe(true);
  await undo(page);
  expect(textOf((await photoOf(page)).layers)).toContain('layer:shape');
});

test('Offset path grows a copy under the shape, and Smooth rounds it out', async ({
  page,
}) => {
  await stubPaper(page);
  await canvas(page);
  const data = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.4, 0.4, 0.2, 0.2),
  });
  const id = data.stepId as string;
  // 8 px outside the left edge.
  const OUT: Point[] = [[0.38, 0.5]];
  expect(white((await colorsAt(page, OUT))[0])).toBe(true);
  const grown = await pathOps(page, id, 'offset', {
    distance: 5,
    join: 'miter',
  });
  expect(grown).toMatchObject({ changed: true, did: 'Offset path' });
  expect(red((await colorsAt(page, OUT))[0])).toBe(true);
  await undo(page);
  expect(white((await colorsAt(page, OUT))[0])).toBe(true);

  // Smooth through the square's corners bulges past its sides.
  const ABOVE: Point[] = [[0.5, 0.38]];
  const smooth = await pathOps(page, id, 'smooth');
  expect(smooth).toMatchObject({ changed: true, did: 'Smooth path' });
  expect(red((await colorsAt(page, ABOVE))[0])).toBe(true);
});

test('the Pathfinder’s pieces: divide keeps the look, crop and minus back keep a part', async ({
  page,
}) => {
  await stubPaper(page);
  await canvas(page);
  const shapes = async () => {
    const back = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ff0000',
      placement: box(0.1, 0.3, 0.4, 0.4),
    });
    const front = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#0000ff',
      placement: box(0.3, 0.3, 0.4, 0.4),
    });
    return [back.stepId as string, front.stepId as string];
  };
  const combine = (ids: string[], op: string) =>
    call(page, 'combine_shapes', { photoId: null, ids, op });
  // The back alone, both, the front alone.
  const POINTS: Point[] = [
    [0.2, 0.5],
    [0.4, 0.5],
    [0.6, 0.5],
  ];
  const ids = await shapes();
  const divided = await combine(ids, 'divide');
  expect(divided).toMatchObject({ changed: true, did: 'Divide shapes' });
  expect(divided.stepIds).toHaveLength(3);
  const faces = await colorsAt(page, POINTS);
  expect(red(faces[0])).toBe(true);
  expect(blue(faces[1])).toBe(true);
  expect(blue(faces[2])).toBe(true);
  await undo(page);

  const cropped = await combine(ids, 'crop');
  expect(cropped.stepIds).toHaveLength(1);
  const kept = await colorsAt(page, POINTS);
  expect(white(kept[0])).toBe(true);
  expect(red(kept[1])).toBe(true);
  expect(white(kept[2])).toBe(true);
  await undo(page);

  await combine(ids, 'minus_back');
  const front = await colorsAt(page, POINTS);
  expect(white(front[0])).toBe(true);
  expect(white(front[1])).toBe(true);
  expect(blue(front[2])).toBe(true);
});

test('a width profile thins a line toward its end, on the canvas and in SVG, and outlines as drawn', async ({
  page,
}) => {
  await stubPaper(page);
  await canvas(page);
  // Thin at the end: 20 px wide at 100 px, nothing at 300 px.
  const id = await line(page, { cap: 'butt', widthProfile: 'taper-end' });
  const POINTS: Point[] = [
    [0.3, 0.5 - 8 / 400],
    [0.7, 0.5 - 8 / 400],
    [0.7, 0.5],
  ];
  const [wide, thin, middle] = await colorsAt(page, POINTS);
  expect(red(wide)).toBe(true);
  expect(white(thin)).toBe(true);
  expect(red(middle)).toBe(true);
  // In SVG a filled outline, drawn the same.
  const svg = await svgAt(page, POINTS);
  expect(svg.colors.map(red)).toEqual([true, false, true]);
  // Width points: three times as wide at the end.
  await setValues(page, id, {
    widthProfile: 'custom',
    widthPoints: [
      { at: 0, width: 100 },
      { at: 100, width: 300 },
    ],
  });
  const [, wider] = await colorsAt(page, [
    [0.3, 0.5],
    [0.74, 0.5 - 25 / 400],
  ]);
  expect(red(wider)).toBe(true);
  // Outline stroke keeps the shape it draws.
  const { stepId } = await call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId: id,
    action: 'outline_stroke',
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
  expect(stepId).toEqual(expect.any(String));
  expect(red((await colorsAt(page, [[0.74, 0.5 - 25 / 400]]))[0])).toBe(true);
});

test('Object › Path: split into a grid, divide the shape below, clean up', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff');
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.4, 0.4),
  });
  // 160 × 120 px into four, a 30 px gutter (10% of 300) between.
  const grid = await pathOps(page, red.stepId as string, 'split_grid', {
    rows: 2,
    columns: 2,
    distance: 10,
  });
  expect(grid.stepIds).toHaveLength(4);
  const [cell, gutter] = await colorsAt(page, [
    [0.18, 0.175],
    [0.3, 0.3],
  ]);
  expect(near(cell, [255, 0, 0])).toBe(true);
  expect(near(gutter, [255, 255, 255])).toBe(true);
  // A black ellipse over a blue square cuts it in two, and goes.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.6, 0.1, 0.3, 0.6),
  });
  const cutter = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#000000',
    placement: box(0.7, 0.2, 0.3, 0.3),
  });
  const cut = await pathOps(page, cutter.stepId as string, 'divide_below');
  expect(cut.stepIds).toHaveLength(2);
  const [inside, outside] = await colorsAt(page, [
    [0.8, 0.35],
    [0.65, 0.6],
  ]);
  expect(near(inside, [0, 0, 255])).toBe(true);
  expect(near(outside, [0, 0, 255])).toBe(true);
  // Text with no letters is cleaned up.
  const empty = await addLayer(page, 'layer:text', { text: ' ' });
  const cleaned = await call(page, 'path_ops', {
    photoId: null,
    stepId: null,
    action: 'clean_up',
    distance: null,
    join: null,
    tolerance: null,
    columns: null,
    rows: null,
    highlight: null,
    at: null,
    color: null,
    width: null,
    guides: null,
  });
  expect(cleaned.ids).toContain(empty.stepId);
});
