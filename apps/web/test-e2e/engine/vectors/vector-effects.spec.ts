import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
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
  photoOf,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Illustrator's live effects (Offset Path, Round Corners, Transform with
 * copies, Roughen, Scribble, Free Distort, Tweak, Convert to Shape …) and Envelope Distort
 * on a shape, as an agent sets them (set_values with `effects`, `warp`,
 * `warpMesh`), and Expand Appearance
 * (path_ops "expand"). The canvas and the SVG draw the same bent outline,
 * as vectors; expanding it changes nothing that shows.
 */

const green = ([r, g, b]: Color) => g > 150 && r < 90 && b < 90;
const white = ([r, g, b]: Color) => r > 230 && g > 230 && b > 230;

/** A white 400 × 400 canvas and a green shape (a square from 100 to 300 px); its step id. */
async function square(page: Page, values: Record<string, unknown> = {}) {
  await start(page);
  await newCanvas(page, 400, 400);
  const data = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00ff00',
    placement: box(0.25, 0.25, 0.5, 0.5),
    ...values,
  });
  return data.stepId as string;
}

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

/**
 * Each way's colors at `points`, as green (true) or white (false); the
 * SVG draws the outline as a path, not a picture of it.
 */
async function greens(page: Page, points: Point[]) {
  const { canvas, svg, markup } = await everyWay(page, points);
  for (const colors of [...canvas, ...svg]) {
    expect(green(colors) || white(colors), `${colors}`).toBe(true);
  }
  expect(markup).toContain('<path');
  expect(markup).not.toContain('<image');
  return { canvas: canvas.map(green), svg: svg.map(green) };
}

const expand = (page: Page, stepId: string) =>
  call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId,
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

test('Offset Path grows the square live, the same on the canvas and in SVG', async ({
  page,
}) => {
  const id = await square(page);
  // 5% of the 400 px side: 20 px all round, the corners sharp.
  await setValues(page, id, { effects: [{ type: 'offset', amount: 5 }] });
  const POINTS: Point[] = [
    // 4 px past the old left edge: in the grown square.
    [0.24, 0.5],
    // Past the grown edge.
    [0.18, 0.5],
    // The grown corner, sharp.
    [0.205, 0.205],
  ];
  const seen = await greens(page, POINTS);
  expect(seen.canvas).toEqual([true, false, true]);
  expect(seen.svg).toEqual(seen.canvas);
  // Shrunk instead, the old edge is out of it.
  await setValues(page, id, { effects: [{ type: 'offset', amount: -5 }] });
  const shrunk = await greens(page, [
    [0.27, 0.5],
    [0.5, 0.5],
  ]);
  expect(shrunk.canvas).toEqual([false, true]);
});

test('live corners: one corner cut straight, then round the other way, as vectors', async ({
  page,
}) => {
  const id = await square(page);
  // The first corner drawn (top left) only, 40 px back along both sides.
  await setValues(page, id, {
    effects: [{ type: 'round', radius: 10, corner: 'chamfer', at: [1] }],
  });
  const POINTS: Point[] = [
    // Inside the cut-off triangle, past its cut, and the top right corner.
    [0.26, 0.26],
    [0.31, 0.31],
    [0.74, 0.26],
  ];
  const chamfer = await greens(page, POINTS);
  expect(chamfer.canvas).toEqual([false, true, true]);
  expect(chamfer.svg).toEqual(chamfer.canvas);
  // Inverted: a quarter disc 40 px about the corner taken out.
  await setValues(page, id, {
    effects: [{ type: 'round', radius: 10, corner: 'inverted', at: [1] }],
  });
  const inverted = await greens(page, POINTS);
  expect(inverted.canvas).toEqual([false, false, true]);
  expect(inverted.svg).toEqual(inverted.canvas);
});

test('Round Corners and Transform with copies, then Expand Appearance draws the same', async ({
  page,
}) => {
  const id = await square(page, { placement: box(0.1, 0.1, 0.2, 0.2) });
  await setValues(page, id, {
    effects: [
      // A 40 px radius: each corner cut back along both sides.
      { type: 'round', radius: 10 },
      // Two copies, each 40% of the side (160 px) further right.
      { type: 'transform', moveX: 40, copies: 2 },
    ],
  });
  const POINTS: Point[] = [
    // The first square's middle, and its corner rounded away.
    [0.2, 0.2],
    [0.105, 0.105],
    // The copies' middles, and the gaps between.
    [0.6, 0.2],
    [0.8, 0.2],
    [0.4, 0.2],
  ];
  const live = await greens(page, POINTS);
  expect(live.canvas).toEqual([true, false, true, false, false]);
  // The last copy runs past the canvas: 0.9 to 1.1.
  const last = await greens(page, [[0.95, 0.2]]);
  expect(last.canvas).toEqual([true]);
  expect(live.svg).toEqual(live.canvas);

  const made = await expand(page, id);
  expect(made).toMatchObject({ changed: true, did: 'Expand appearance' });
  expect(made.stepIds).toHaveLength(3);
  const read = await photoOf(page, null, 'layers');
  expect(JSON.stringify(read)).not.toContain('"effects"');
  const baked = await greens(page, POINTS);
  expect(baked.canvas).toEqual(live.canvas);
  // One undo brings the live effects back.
  await undo(page);
  const again = await photoOf(page, null, id);
  expect(JSON.stringify(again)).toContain('"round"');
});

test('an envelope bends the square by a style or a mesh, and comes off again', async ({
  page,
}) => {
  const id = await square(page);
  // Arch: the middle of the top lifted 15% of the box (30 px), the corners not.
  await setValues(page, id, { warp: 'arch', warpBend: 50 });
  const ARCH: Point[] = [
    [0.5, 0.2],
    [0.26, 0.2],
    [0.5, 0.5],
  ];
  const arched = await greens(page, ARCH);
  expect(arched.canvas).toEqual([true, false, true]);
  expect(arched.svg).toEqual(arched.canvas);

  // A mesh of four corners, the bottom right one pulled out to the canvas's.
  await setValues(page, id, {
    warp: 'mesh',
    warpMesh: { columns: 2, rows: 2, points: [0, 0, 1, 0, 0, 1, 1.5, 1.5] },
  });
  const MESH: Point[] = [
    [0.9, 0.9],
    [0.2, 0.9],
  ];
  const meshed = await greens(page, MESH);
  expect(meshed.canvas).toEqual([true, false]);
  expect(meshed.svg).toEqual(meshed.canvas);

  // Expanded, a plain path draws it; released instead, the square is back.
  const before = await everyWay(page, MESH);
  const made = await expand(page, id);
  expect(made.stepIds).toEqual([expect.any(String)]);
  expect((await everyWay(page, MESH)).canvas).toEqual(before.canvas);
  await undo(page);
  await setValues(page, id, { warp: 'none' });
  const released = await everyWay(page, MESH);
  expect(released.canvas.map(green)).toEqual([false, false]);
});

test('Roughen and Zig Zag draw the same at any size, as the full picture', async ({
  page,
}) => {
  const id = await square(page, { strokeWidth: 1, stroke: '#00ff00' });
  await setValues(page, id, {
    effects: [
      { type: 'zigzag', size: 3, ridges: 4, points: 'corner' },
      { type: 'roughen', size: 1, detail: 5, seed: 7 },
    ],
  });
  const POINTS: Point[] = [
    [0.5, 0.5],
    [0.05, 0.05],
  ];
  const full = await greens(page, POINTS);
  expect(full.canvas).toEqual([true, false]);
  // The small export is the same drawing, smaller: the middle and the
  // corners say the same.
  const small = await exported(page, { saveFor: 'small' });
  const shown = await colorsOf(page, small, POINTS);
  expect(shown.map(green)).toEqual(full.canvas);
  // Nothing to expand once the effects are off.
  await setValues(page, id, { effects: [] });
  expect(await expand(page, id)).toMatchObject({ changed: false });
});

test('Make with Top Object bends the square into the ellipse on top, which goes', async ({
  page,
}) => {
  const id = await square(page);
  const top = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  const made = await call(page, 'combine_shapes', {
    photoId: null,
    ids: [id, top.stepId],
    op: 'envelope',
  });
  expect(made.stepIds).toEqual([id]);
  // Out to the ellipse's top, not its corner; no red left.
  const bent = await greens(page, [
    [0.5, 0.13],
    [0.14, 0.14],
    [0.5, 0.5],
  ]);
  expect(bent.canvas).toEqual([true, false, true]);
  expect(bent.svg).toEqual(bent.canvas);
});

test('Distort Appearance bends the stroke with the outline, kept when expanded', async ({
  page,
}) => {
  const black = ([r, g, b]: Color) => r < 60 && g < 60 && b < 60;
  const id = await square(page, {
    stroke: '#000000',
    strokeWidth: 4,
    warp: 'arch',
    warpBend: 50,
    warpAppearance: true,
  });
  // The top's middle lifted 30 px (to 70), the stroke round it.
  const ON: Point[] = [
    [0.5, 0.175],
    [0.5, 0.5],
  ];
  const drawn = await everyWay(page, ON);
  expect(drawn.canvas.map(black)).toEqual([true, false]);
  expect(drawn.svg.map(black)).toEqual(drawn.canvas.map(black));
  // A filled outline in SVG, not a stroke.
  expect(drawn.markup).not.toContain('stroke-width');
  const made = await expand(page, id);
  expect(made.stepIds).toHaveLength(2);
  expect((await everyWay(page, ON)).canvas.map(black)).toEqual([true, false]);
});

test('Scribble fills the square with one line back and forth, kept when expanded', async ({
  page,
}) => {
  const id = await square(page);
  // Units of 4 px: rows 40 px apart, the line 12 px wide, flat across.
  await setValues(page, id, {
    effects: [
      {
        type: 'scribble',
        angle: 0,
        width: 3,
        spacing: 10,
        spacingVariation: 0,
        overlap: 0,
        overlapVariation: 0,
        curviness: 0,
        curvinessVariation: 0,
      },
    ],
  });
  const POINTS: Point[] = [
    // On rows (120, 200 px down) and between them.
    [0.5, 0.3],
    [0.5, 0.35],
    [0.5, 0.5],
    [0.5, 0.55],
    // The first turn on the right, the next on the left.
    [0.75, 0.35],
    [0.25, 0.35],
    [0.25, 0.45],
  ];
  const live = await greens(page, POINTS);
  expect(live.canvas).toEqual([true, false, true, false, true, false, true]);
  expect(live.svg).toEqual(live.canvas);

  await expand(page, id);
  expect((await greens(page, POINTS)).canvas).toEqual(live.canvas);
});

test('Free Distort and Tweak move the square’s corners', async ({ page }) => {
  const id = await square(page);
  // The top right corner a half of the width (100 px) further right.
  await setValues(page, id, {
    effects: [{ type: 'free-distort', topRightX: 50 }],
  });
  const POINTS: Point[] = [
    [0.85, 0.3],
    [0.5, 0.5],
    [0.85, 0.7],
  ];
  const distorted = await greens(page, POINTS);
  expect(distorted.canvas).toEqual([true, true, false]);
  expect(distorted.svg).toEqual(distorted.canvas);

  // Tweaked as well: the outline moves, the middle stays filled.
  await setValues(page, id, {
    effects: [
      { type: 'free-distort', topRightX: 50 },
      { type: 'tweak', horizontal: 10, vertical: 10, seed: 2 },
    ],
  });
  const before = await exported(page);
  const tweaked = await greens(page, [[0.5, 0.5]]);
  expect(tweaked.canvas).toEqual([true]);
  await setValues(page, id, {
    effects: [
      { type: 'free-distort', topRightX: 50 },
      { type: 'tweak', horizontal: 10, vertical: 10, seed: 3 },
    ],
  });
  expect((await exported(page)).bytes.equals(before.bytes)).toBe(false);
});

test('Convert to Shape draws an ellipse or a wider rectangle round the square', async ({
  page,
}) => {
  const id = await square(page);
  await setValues(page, id, {
    effects: [
      { type: 'shape', shape: 'ellipse', extraWidth: 0, extraHeight: 0 },
    ],
  });
  // The square's corner falls outside the circle in its bounds.
  const POINTS: Point[] = [
    [0.27, 0.27],
    [0.5, 0.5],
    [0.2, 0.5],
    [0.5, 0.2],
  ];
  const round = await greens(page, POINTS);
  expect(round.canvas).toEqual([false, true, false, false]);
  expect(round.svg).toEqual(round.canvas);

  // 20% of the shorter side (80 px) wider, as a rectangle: 60 to 340 px across.
  await setValues(page, id, {
    effects: [{ type: 'shape', shape: 'rect', extraWidth: 20, extraHeight: 0 }],
  });
  const wide = await greens(page, POINTS);
  expect(wide.canvas).toEqual([true, true, true, false]);
  expect(wide.svg).toEqual(wide.canvas);
  await expand(page, id);
  expect((await greens(page, POINTS)).canvas).toEqual(wide.canvas);
});
