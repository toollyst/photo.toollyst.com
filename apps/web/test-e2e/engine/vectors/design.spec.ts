import type { Page } from '@playwright/test';

import { expect, stubPaper, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  type Point,
  photoOf,
  setValues,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Composing on a blank canvas: shapes beyond rectangles, gradients,
 * outlines, text set in a box, paths, combining shapes, aligning, and
 * layer styles. Ported from design.spec.ts and layer-styles.spec.ts,
 * without their screens: the checks read the exported file.
 */

const BOX = box(0.25, 0.25, 0.5, 0.5);

/** A white 400 × 400 canvas. */
async function canvas(page: Page) {
  await start(page);
  await newCanvas(page, 400, 400);
}

/** A red shape in BOX unless told otherwise; its step and layer ids. */
const shape = async (page: Page, values: Record<string, unknown>) => {
  const data = await addLayer(page, 'layer:shape', {
    placement: BOX,
    fill: '#ff0000',
    ...values,
  });
  return { stepId: data.stepId as string, layerId: data.layerId as string };
};

const red = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
const green = ([r, g, b]: number[]) => g > 150 && r < 90 && b < 90;
const blue = ([r, g, b]: number[]) => r < 60 && g < 60 && b > 200;
const black = ([r, g, b]: number[]) => r < 40 && g < 40 && b < 40;
const white = ([r, g, b]: number[]) => r > 230 && g > 230 && b > 230;

test('a star fills its middle and leaves its box’s corners', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, { shape: 'star', points: 5, depth: 50 });
  const [middle, corner] = await colorsAt(page, [
    [0.5, 0.52],
    [0.27, 0.27],
  ]);
  expect(red(middle)).toBe(true);
  expect(white(corner)).toBe(true);
});

test('an arrow has a shaft, a polygon and a speech bubble their outlines', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, { shape: 'arrow' });
  let [middle, above] = await colorsAt(page, [
    [0.4, 0.5],
    [0.3, 0.3],
  ]);
  expect(red(middle)).toBe(true);
  // Above the shaft, behind the head: the canvas.
  expect(white(above)).toBe(true);

  await undo(page);
  await shape(page, { shape: 'bubble', radius: 10 });
  [middle, above] = await colorsAt(page, [
    [0.5, 0.4],
    // Below the body on the right: no tail there.
    [0.7, 0.72],
  ]);
  expect(red(middle)).toBe(true);
  expect(white(above)).toBe(true);

  await undo(page);
  await shape(page, { shape: 'polygon', points: 6 });
  [middle] = await colorsAt(page, [[0.5, 0.5]]);
  expect(red(middle)).toBe(true);
});

test('a gradient runs from one color to the other, and through every color between', async ({
  page,
}) => {
  await canvas(page);
  const { stepId } = await shape(page, {
    shape: 'rect',
    fillStyle: 'gradient',
    fillEnd: '#0000ff',
    fillAngle: 0,
    strokeWidth: 1,
    dash: 'dashed',
  });
  const [left, right] = await colorsAt(page, [
    [0.3, 0.5],
    [0.7, 0.5],
  ]);
  expect(left[0]).toBeGreaterThan(left[2]);
  expect(right[2]).toBeGreaterThan(right[0]);

  // A color in the middle; the box runs 0.25–0.75 across.
  await setValues(page, stepId, {
    fillStops: [{ at: 50, color: '#00ff00' }],
    strokeWidth: 0,
  });
  const points: Point[] = [
    [0.26, 0.5],
    [0.5, 0.5],
    [0.74, 0.5],
  ];
  const [start, middle, end] = await colorsAt(page, points);
  expect(red(start)).toBe(true);
  expect(green(middle)).toBe(true);
  expect(blue(end)).toBe(true);

  // Taken out again: two colors.
  await setValues(page, stepId, { fillStops: [] });
  expect(green((await colorsAt(page, [[0.5, 0.5]]))[0])).toBe(false);
});

/** Black text, placed anywhere in a box from 10% to 90%. */
const text = (page: Page, values: Record<string, unknown>) =>
  addLayer(page, 'layer:text', {
    position: 'free',
    color: '#000000',
    placement: box(0.1, 0.1, 0.8, 0.8),
    ...values,
  });

/** Whether any of the points across a row at `y` is dark. */
async function inkAt(page: Page, y: number, from = 0.11, to = 0.89) {
  const points: Point[] = [];
  for (let x = from; x <= to; x += 0.01) points.push([x, y]);
  const found = await colorsAt(page, points);
  return found.some(([r, g, b]) => r + g + b < 300);
}

test('wrapped text keeps its size and breaks into lines in its box', async ({
  page,
}) => {
  await canvas(page);
  await text(page, {
    text: 'wrap these words into several lines inside the box',
    fit: 'wrap',
    size: 10,
    align: 'left',
  });
  // 40 px letters, 1.2 lines apart, from the box's top at 40 px: a third
  // line sits around 140–180 px down.
  expect(await inkAt(page, 0.4)).toBe(true);
  expect(await inkAt(page, 0.88)).toBe(false);
});

test('align puts the lines of a block to one side', async ({ page }) => {
  await canvas(page);
  await text(page, {
    text: 'Hi\nmuch longer line',
    fit: 'wrap',
    size: 8,
    align: 'right',
  });
  // The short first line sits at the right of the box.
  expect(await inkAt(page, 0.14, 0.7, 0.89)).toBe(true);
  expect(await inkAt(page, 0.14, 0.11, 0.4)).toBe(false);
});

test('a Google font loads for the text that uses it, and the text draws', async ({
  page,
  googleFonts,
}) => {
  await canvas(page);
  await text(page, { text: 'Lobster', font: 'g:Lobster', fit: 'fill' });
  expect(await inkAt(page, 0.5)).toBe(true);
  expect(googleFonts).toContain('Lobster');
});

test('Align puts a shape at the canvas’s edge, or several in line', async ({
  page,
}) => {
  await canvas(page);
  const first = await shape(page, {
    shape: 'rect',
    placement: box(0.1, 0.1, 0.2, 0.2),
  });
  const align = (ids: string[], how: string) =>
    call(page, 'align', { photoId: null, ids, how });
  await align([first.stepId], 'right');
  const points: Point[] = [
    [0.15, 0.2],
    [0.9, 0.2],
  ];
  const [left, right] = await colorsAt(page, points);
  expect(white(left)).toBe(true);
  expect(red(right)).toBe(true);

  // A second shape: the two line up with each other.
  const second = await shape(page, {
    shape: 'rect',
    placement: box(0.1, 0.6, 0.2, 0.2),
  });
  await align([first.stepId, second.stepId], 'left');
  // The one at the right edge comes to the other's left side.
  const [moved, gone] = await colorsAt(page, points);
  expect(red(moved)).toBe(true);
  expect(white(gone)).toBe(true);
});

test('a path layer fills its closed shape', async ({ page }) => {
  await canvas(page);
  // A triangle with one curved side, in the box's 0–1 units.
  await addLayer(page, 'layer:path', {
    placement: BOX,
    fill: '#ff0000',
    path: [
      {
        closed: true,
        points: [
          { x: 0, y: 1, in: null, out: null },
          { x: 0.5, y: 0, in: null, out: { x: 1, y: 0.2 } },
          { x: 1, y: 1, in: { x: 1, y: 0.6 }, out: null },
        ],
      },
    ],
  });
  const [inside, corner] = await colorsAt(page, [
    [0.5, 0.65],
    [0.27, 0.3],
  ]);
  expect(red(inside)).toBe(true);
  expect(white(corner)).toBe(true);
  expect(textOf((await photoOf(page)).layers)).toContain('"name":"Path"');
});

const act = (page: Page, id: string, action: string) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action,
    name: null,
    with: null,
  });

test('Convert to path turns a shape into a path that draws the same, and undo brings the shape back', async ({
  page,
}) => {
  await canvas(page);
  const { stepId } = await shape(page, { shape: 'rect', radius: 30 });
  const made = await act(page, stepId, 'to_path');
  expect(made).toMatchObject({ changed: true, did: 'Convert to path' });
  const layers = (await photoOf(page, null, 'layers')).layers;
  expect(textOf(layers)).not.toContain('layer:shape');
  // Four round corners, two points each.
  const path = /"path":(\[.*?\]),"/.exec(textOf(layers));
  expect(path).not.toBeNull();
  expect(JSON.parse(path?.[1] ?? '[]')[0].points).toHaveLength(8);
  // The round corner still leaves the box's very corner clear.
  const [middle, corner] = await colorsAt(page, [
    [0.5, 0.5],
    [0.255, 0.255],
  ]);
  expect(red(middle)).toBe(true);
  expect(white(corner)).toBe(true);

  await undo(page);
  expect(textOf((await photoOf(page)).layers)).toContain('layer:shape');
});

const combine = (page: Page, ids: string[], op: string) =>
  call(page, 'combine_shapes', { photoId: null, ids, op });

test('Combine shapes unites two shapes in the bottom one’s color, and one undo splits them', async ({
  page,
}) => {
  const paper = await stubPaper(page);
  await canvas(page);
  const one = await shape(page, {
    shape: 'rect',
    placement: box(0.2, 0.2, 0.4, 0.4),
  });
  const two = await shape(page, {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.4, 0.4, 0.4, 0.4),
  });
  const united = await combine(page, [one.stepId, two.stepId], 'unite');
  expect(united).toMatchObject({ changed: true, did: 'Unite shapes' });
  const listed = textOf((await photoOf(page)).layers);
  expect(listed).not.toContain('layer:shape');
  expect(listed.match(/layer:path/g)).toHaveLength(1);
  expect(paper.count).toBe(1);
  const points: Point[] = [
    [0.7, 0.7],
    [0.3, 0.3],
    [0.75, 0.25],
  ];
  const [front, bottom, outside] = await colorsAt(page, points);
  expect(red(front)).toBe(true);
  expect(red(bottom)).toBe(true);
  expect(white(outside)).toBe(true);

  await undo(page);
  expect(
    textOf((await photoOf(page)).layers).match(/layer:shape/g),
  ).toHaveLength(2);
  expect(blue((await colorsAt(page, [[0.7, 0.7]]))[0])).toBe(true);
});

test('Subtract front cuts a hole where the front shape was', async ({
  page,
}) => {
  await stubPaper(page);
  await canvas(page);
  const back = await shape(page, {
    shape: 'rect',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  const front = await shape(page, {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.4, 0.4, 0.2, 0.2),
  });
  await combine(page, [back.stepId, front.stepId], 'subtract');
  const [hole, ring] = await colorsAt(page, [
    [0.5, 0.5],
    [0.2, 0.2],
  ]);
  expect(white(hole)).toBe(true);
  expect(red(ring)).toBe(true);
});

test('a star becomes a path, and two shapes intersect', async ({ page }) => {
  await stubPaper(page);
  await canvas(page);
  const star = await shape(page, {
    shape: 'star',
    placement: box(0.05, 0.05, 0.2, 0.2),
  });
  expect(await act(page, star.stepId, 'to_path')).toMatchObject({
    changed: true,
    did: 'Convert to path',
  });
  const one = await shape(page, { placement: box(0.3, 0.3, 0.4, 0.4) });
  const two = await shape(page, {
    fill: '#0000ff',
    placement: box(0.5, 0.5, 0.4, 0.4),
  });
  expect(
    await combine(page, [one.stepId, two.stepId], 'intersect'),
  ).toMatchObject({ changed: true, did: 'Intersect shapes' });
  const [shared, onlyOne, onlyTwo, starMiddle] = await colorsAt(page, [
    [0.6, 0.6],
    [0.35, 0.35],
    [0.85, 0.85],
    [0.15, 0.16],
  ]);
  expect(red(shared)).toBe(true);
  expect(white(onlyOne)).toBe(true);
  expect(white(onlyTwo)).toBe(true);
  expect(red(starMiddle)).toBe(true);
  const listed = textOf((await photoOf(page, null, 'layers')).layers);
  expect(listed).not.toContain('layer:shape');
  expect(listed).toContain('layer:path');
});

test('a stroke and a drop shadow are drawn from what is on the layer', async ({
  page,
}) => {
  await canvas(page);
  // A blue square in the middle, 140–260 px, on a layer of its own.
  const { layerId } = await shape(page, {
    placement: box(0.35, 0.35, 0.3, 0.3),
    fill: '#0000ff',
  });
  // The middle, just left of it, 20 px below it, and a corner.
  const points: Point[] = [
    [0.5, 0.5],
    [0.34, 0.5],
    [0.5, 0.7],
    [0.1, 0.1],
  ];
  let [middle, left, below, corner] = await colorsAt(page, points);
  expect(blue(middle)).toBe(true);
  expect(white(left)).toBe(true);
  expect(white(below)).toBe(true);

  await setValues(page, layerId, {
    // 2 % of 400 px: an 8 px outline outside the square.
    styleStroke: true,
    styleStrokeColor: '#ff0000',
    styleStrokeWidth: 2,
    // Light from straight above: a hard shadow 40 px down.
    styleShadow: true,
    styleShadowOpacity: 100,
    styleShadowAngle: 90,
    styleShadowDistance: 10,
    styleShadowSize: 0,
  });
  [middle, left, below, corner] = await colorsAt(page, points);
  // The square stays on top of its style.
  expect(blue(middle)).toBe(true);
  expect(red(left)).toBe(true);
  expect(black(below)).toBe(true);
  expect(white(corner)).toBe(true);

  // Switched off, the layer is as it was.
  await setValues(page, layerId, { styleStroke: false, styleShadow: false });
  [middle, left, below] = await colorsAt(page, points);
  expect(blue(middle)).toBe(true);
  expect(white(left)).toBe(true);
  expect(white(below)).toBe(true);
});

test('bevel & emboss lights the top edge and shades the bottom; a gradient overlay paints it', async ({
  page,
}) => {
  await canvas(page);
  // A gray square, 140–260 px.
  const { layerId } = await shape(page, {
    placement: box(0.35, 0.35, 0.3, 0.3),
    fill: '#808080',
  });
  const points: Point[] = [
    [0.5, 0.36],
    [0.5, 0.5],
    [0.5, 0.64],
  ];
  // Lit from straight above, 3 % (12 px) sides.
  await setValues(page, layerId, {
    styleBevel: true,
    styleBevelAngle: 90,
    styleBevelSize: 3,
    styleBevelHighlightOpacity: 100,
    styleBevelShadowOpacity: 100,
  });
  let [top, middle, bottom] = await colorsAt(page, points);
  expect(top[0]).toBeGreaterThan(middle[0] + 30);
  expect(bottom[0]).toBeLessThan(middle[0] - 30);
  expect(Math.abs(middle[0] - 128)).toBeLessThan(6);

  // Black at the bottom to white at the top, inside the square only.
  await setValues(page, layerId, {
    styleBevel: false,
    styleGradient: true,
    styleGradientFrom: '#000000',
    styleGradientTo: '#ffffff',
    styleGradientAngle: 90,
  });
  [top, middle, bottom] = await colorsAt(page, points);
  expect(top[0]).toBeGreaterThan(200);
  expect(bottom[0]).toBeLessThan(55);
  const [outside] = await colorsAt(page, [[0.1, 0.1]]);
  expect(white(outside)).toBe(true);
});

test('blend if hides a layer where what is under it is bright', async ({
  page,
}) => {
  await canvas(page);
  // Dark on the left half, the white canvas on the right.
  await shape(page, { placement: box(0, 0, 0.5, 1), fill: '#202020' });
  // A red band across both.
  const { layerId } = await shape(page, {
    placement: box(0, 0.4, 1, 0.2),
    fill: '#ff0000',
  });
  await setValues(page, layerId, {
    styleBlendIf: true,
    styleBlendIfUnderWhiteFade: 100,
    styleBlendIfUnderWhite: 128,
  });
  const [overDark, overWhite] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(red(overDark)).toBe(true);
  expect(white(overWhite)).toBe(true);
});

test('Fill opacity hides what is on a layer but not its effects; its shadow is knocked out and multiplies', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffff00');
  // A blue square, 140–260 px.
  const { layerId } = await shape(page, {
    placement: box(0.35, 0.35, 0.3, 0.3),
    fill: '#0000ff',
  });
  const points: Point[] = [
    [0.5, 0.5],
    [0.34, 0.5],
    [0.5, 0.66],
  ];
  // Fill 0 with a stroke: only the outline shows (a classic).
  await setValues(page, layerId, {
    styleFill: 0,
    styleStroke: true,
    styleStrokeColor: '#ff0000',
    styleStrokeWidth: 2,
  });
  let [middle, left] = await colorsAt(page, points);
  expect(middle).toEqual([255, 255, 0]);
  expect(left).toEqual([255, 0, 0]);
  // A cyan shadow 8 px down: multiplied over yellow it is green, and none
  // of it shows through the square.
  await setValues(page, layerId, {
    styleStroke: false,
    styleShadow: true,
    styleShadowColor: '#00ffff',
    styleShadowOpacity: 100,
    styleShadowAngle: 90,
    styleShadowDistance: 2,
    styleShadowSize: 0,
  });
  let below: number[];
  [middle, , below] = await colorsAt(page, points);
  expect(below).toEqual([0, 255, 0]);
  expect(middle).toEqual([255, 255, 0]);
  await setValues(page, layerId, { styleShadowKnockout: false });
  [middle] = await colorsAt(page, points);
  expect(middle).toEqual([0, 255, 0]);
  // Drawn normally, it is its own color.
  await setValues(page, layerId, { styleShadowBlend: 'source-over' });
  [, , below] = await colorsAt(page, points);
  expect(below).toEqual([0, 255, 255]);
});

test('a knockout layer cuts through to the bottom of its layer, or to the photo', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffff00');
  const whole = box(0, 0, 1, 1);
  // A green layer, then a blue one with a layer in it holding a red square.
  await shape(page, { placement: whole, fill: '#00ff00' });
  const { layerId: outer } = await shape(page, {
    placement: whole,
    fill: '#0000ff',
  });
  const inner = (await addLayer(page, 'layer:board', null, outer))
    .layerId as string;
  await addLayer(
    page,
    'layer:shape',
    { placement: box(0.35, 0.35, 0.3, 0.3), fill: '#ff0000' },
    inner,
  );
  const points: Point[] = [
    [0.5, 0.5],
    [0.2, 0.2],
  ];
  let [middle, around] = await colorsAt(page, points);
  expect(red(middle)).toBe(true);
  // Shallow, its Fill at 0: a hole down to the bottom of the blue layer,
  // so the green one under it shows.
  await setValues(page, inner, { styleKnockout: 'shallow', styleFill: 0 });
  [middle, around] = await colorsAt(page, points);
  expect(middle).toEqual([0, 255, 0]);
  expect(blue(around)).toBe(true);
  // Deep: down to the photo.
  await setValues(page, inner, { styleKnockout: 'deep' });
  [middle] = await colorsAt(page, points);
  expect(middle).toEqual([255, 255, 0]);
  // Half its opacity: half the hole.
  await setValues(page, inner, { opacity: 50 });
  [middle] = await colorsAt(page, points);
  expect(near(middle, [128, 128, 128], 4)).toBe(true);
  // No knockout: with its Fill at 0, nothing of it shows.
  await setValues(page, inner, { styleKnockout: 'none', opacity: 100 });
  [middle] = await colorsAt(page, points);
  expect(blue(middle)).toBe(true);
});

test('a glow fades by distance when Precise, and its noise specks it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#000000');
  // A white square, 140–260 px, with a red glow 5 % (20 px) out.
  const { layerId } = await shape(page, {
    placement: box(0.35, 0.35, 0.3, 0.3),
    fill: '#ffffff',
  });
  await setValues(page, layerId, {
    styleGlow: true,
    styleGlowColor: '#ff0000',
    styleGlowOpacity: 100,
    styleGlowBlend: 'source-over',
    styleGlowSize: 5,
    styleGlowTechnique: 'precise',
  });
  // 10 px out of the left edge: about half way along the fade.
  const out: Point = [130 / 400, 0.5];
  let [red] = await colorsAt(page, [out]);
  expect(red[0]).toBeGreaterThan(110);
  expect(red[0]).toBeLessThan(150);
  // Softer: blurred, less of it reaches as far.
  await setValues(page, layerId, { styleGlowTechnique: 'softer' });
  [red] = await colorsAt(page, [out]);
  expect(red[0]).toBeLessThan(110);
  // Noise: neighbours along the glow differ.
  await setValues(page, layerId, {
    styleGlowTechnique: 'precise',
    styleGlowNoise: 100,
  });
  const row = await colorsAt(
    page,
    Array.from({ length: 8 }, (_, i): Point => [(124 + i) / 400, 0.5]),
  );
  expect(new Set(row.map(([r]) => r)).size).toBeGreaterThan(4);
});

test('a glow can be a gradient out from the edge, its range moving the colors', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#000000');
  // A white square, 140–260 px; a glow 10 % (40 px) out, red to blue.
  const { layerId } = await shape(page, {
    placement: box(0.35, 0.35, 0.3, 0.3),
    fill: '#ffffff',
  });
  await setValues(page, layerId, {
    styleGlow: true,
    styleGlowFill: 'gradient',
    styleGlowColor: '#ff0000',
    styleGlowColorEnd: '#0000ff',
    styleGlowOpacity: 100,
    styleGlowBlend: 'source-over',
    styleGlowSize: 10,
    styleGlowTechnique: 'precise',
  });
  const [near, middle, far] = await colorsAt(page, [
    [136 / 400, 0.5],
    [120 / 400, 0.5],
    [108 / 400, 0.5],
  ]);
  expect(near[0]).toBeGreaterThan(200);
  expect(near[2]).toBeLessThan(50);
  expect(Math.abs(middle[0] - middle[2])).toBeLessThan(40);
  expect(far[2]).toBeGreaterThan(150);
  expect(far[0]).toBeLessThan(100);
  // A low range keeps the edge's color further out.
  await setValues(page, layerId, { styleGlowRange: 25 });
  const [moved] = await colorsAt(page, [[120 / 400, 0.5]]);
  expect(moved[0]).toBeGreaterThan(200);
});

test('a stroke can be a gradient across what is drawn', async ({ page }) => {
  await canvas(page);
  const { layerId } = await shape(page, {
    placement: box(0.35, 0.35, 0.3, 0.3),
    fill: '#ffffff',
  });
  // 2 % of 400 px: an 8 px outline outside the square, red on the left to
  // blue on the right.
  await setValues(page, layerId, {
    styleStroke: true,
    styleStrokeWidth: 2,
    styleStrokeFill: 'gradient',
    styleStrokeGradientFrom: '#ff0000',
    styleStrokeGradientTo: '#0000ff',
    styleStrokeGradientAngle: 0,
  });
  const [left, right] = await colorsAt(page, [
    [0.34, 0.5],
    [0.66, 0.5],
  ]);
  expect(left[0]).toBeGreaterThan(left[2] + 100);
  expect(right[2]).toBeGreaterThan(right[0] + 100);
});

test('a layer’s style is its own values, each effect’s settings kept while off', async ({
  page,
}) => {
  await canvas(page);
  const { layerId } = await shape(page, {});
  await setValues(page, layerId, { styleShadow: true });
  const one = await photoOf(page, null, layerId);
  expect(textOf(one)).toContain('"styleShadow":true');
  expect(textOf(one)).toContain('styleShadowDistance');
  // Each call an agent makes is its own undo, however close together.
  await setValues(page, layerId, { styleGlow: true });
  // One undo takes the switch back.
  await undo(page);
  expect(textOf(await photoOf(page, null, layerId))).toContain(
    '"styleShadow":true',
  );
  expect(textOf(await photoOf(page, null, 'layers'))).not.toContain(
    '"styleGlow":true',
  );
});
