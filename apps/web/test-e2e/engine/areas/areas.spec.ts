import type { Page } from '@playwright/test';

import { callTool, expect, stubPaper, test } from '../../fixtures';
import { output, colorsAt as outputColors } from '../agent';

/*
 * Area selections and clipping masks (docs/desktop-strategy.md F2). No
 * screen offers them yet, so an agent does them, through the same edits a
 * screen will call; the checks read the output's pixels.
 */

const WHITE = [255, 255, 255];
const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];

/** Within a step of 12 on each channel, as encoding and edges may round. */
const near = (a: number[], b: number[]) =>
  a.every((value, c) => Math.abs(value - b[c]) <= 12);

/** A white 400×300 canvas, with paper.js served from node_modules. */
async function canvas(page: Page) {
  await stubPaper(page);
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background: '#ffffff',
    name: 'poster',
    pages: null,
    gap: null,
  });
}

/** Adds a shape on a layer of its own; its step and layer ids. */
async function shape(page: Page, values: Record<string, unknown>) {
  const { data } = await callTool(
    page,
    'add_layer',
    { photoId: null, toolId: 'layer:shape', values, layerId: null },
    'auto',
  );
  return { stepId: data.stepId as string, layerId: data.layerId as string };
}

const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

/** The output's colors at 0–1 points, with the output shown. */
async function colorsAt(page: Page, points: [number, number][]) {
  return outputColors(page, points);
}

const select = (page: Page, args: Record<string, unknown>) =>
  callTool(
    page,
    'select_area',
    {
      photoId: null,
      how: 'replace',
      xy: null,
      tolerance: null,
      contiguous: null,
      layerId: null,
      range: null,
      colors: null,
      strokes: null,
      channel: null,
      mask: null,
      people: null,
      ...args,
    },
    'auto',
  );

const use = (page: Page, args: Record<string, unknown>) =>
  callTool(
    page,
    'selection',
    {
      photoId: null,
      ids: null,
      amount: null,
      color: null,
      refine: null,
      ...args,
    },
    'auto',
  );

test('Image › Crop cuts the canvas to the box round a selection; the layers stay on their pixels', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.5, 0.5, 0.25, 0.25),
  });
  // An ellipse's box: the window draws it to find where it is.
  await select(page, { kind: 'ellipse', xy: [0.5, 0.5, 0.25, 0.25] });
  const { data } = await use(page, { action: 'crop' });
  expect(data).toMatchObject({ changed: true, did: 'Crop' });
  const cropped = await output(page, [
    [0.05, 0.05],
    [0.5, 0.5],
    [0.95, 0.95],
  ]);
  expect({ width: cropped.width, height: cropped.height }).toEqual({
    width: 100,
    height: 75,
  });
  // The red square, which was in that box, fills the canvas now.
  for (const pixel of cropped.pixels)
    expect(near(pixel.slice(0, 3), RED)).toBe(true);
});

test('a layer clipped by a hidden ellipse shows only inside it, until released', async ({
  page,
}) => {
  await canvas(page);
  const red = await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  const ellipse = await shape(page, {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  // Inside both, red only, the ellipse only.
  const points: [number, number][] = [
    [0.4, 0.5],
    [0.1, 0.1],
    [0.6, 0.5],
  ];
  const clipped = await callTool(
    page,
    'clip',
    { photoId: null, ids: [red.layerId], by: ellipse.layerId, hide: true },
    'auto',
  );
  expect(clipped.data).toMatchObject({ did: 'Create clipping mask' });
  const [inside, outside, other] = await colorsAt(page, points);
  expect(near(inside, RED)).toBe(true);
  expect(near(outside, WHITE)).toBe(true);
  expect(near(other, WHITE)).toBe(true);

  // Moving the ellipse moves the clip: the cache follows what clips.
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: ellipse.stepId,
      values: { placement: box(0, 0, 0.3, 0.3) },
    },
    'auto',
  );
  const [moved, corner] = await colorsAt(page, [
    [0.4, 0.5],
    [0.1, 0.1],
  ]);
  expect(near(moved, WHITE)).toBe(true);
  expect(near(corner, RED)).toBe(true);

  await callTool(
    page,
    'clip',
    { photoId: null, ids: [ellipse.layerId], by: null, hide: null },
    'auto',
  );
  const [all] = await colorsAt(page, [[0.4, 0.9]]);
  expect(near(all, RED)).toBe(true);
});

test('a clip by a shape saves to SVG as a mask that draws the same', async ({
  page,
}) => {
  await canvas(page);
  const red = await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  const ellipse = await shape(page, {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  await callTool(
    page,
    'clip',
    // The layer is clipped (an item on a layer would make the layer a picture).
    { photoId: null, ids: [red.layerId], by: ellipse.stepId, hide: null },
    'auto',
  );
  const exported = (await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: 'svg' },
    'ask',
  )) as unknown as {
    content: { resource?: { mimeType: string; blob: string } }[];
  };
  const file = exported.content[0].resource;
  expect(file?.mimeType).toBe('image/svg+xml');
  const svg = Buffer.from(file?.blob ?? '', 'base64').toString();
  expect(svg).toContain('<mask');
  expect(svg).toContain('mask="url(#');
  // Drawn by the browser, it is the same picture: red inside the ellipse
  // and the half, the ellipse blue over the rest of it.
  const colors = await page.evaluate(async (text) => {
    const url = URL.createObjectURL(
      new Blob([text], { type: 'image/svg+xml' }),
    );
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no context');
    context.drawImage(image, 0, 0);
    URL.revokeObjectURL(url);
    return [
      [0.4, 0.5],
      [0.1, 0.1],
      [0.6, 0.5],
    ].map(([x, y]) => [
      ...context
        .getImageData(
          Math.floor(x * canvas.width),
          Math.floor(y * canvas.height),
          1,
          1,
        )
        .data.slice(0, 3),
    ]);
  }, svg);
  expect(near(colors[0], BLUE)).toBe(true);
  expect(near(colors[1], WHITE)).toBe(true);
  expect(near(colors[2], BLUE)).toBe(true);
});

test('a selection made of a rectangle less an ellipse fills as a vector path', async ({
  page,
}) => {
  await canvas(page);
  await select(page, { kind: 'rect', xy: [0, 0, 0.5, 1] });
  const less = await select(page, {
    kind: 'ellipse',
    how: 'subtract',
    xy: [0.1, 0.3, 0.2, 0.4],
  });
  expect(less.data.area).toEqual({ shapes: 'rect, subtract ellipse' });
  const filled = await use(page, { action: 'fill', color: '#00ff00' });
  expect(filled.data).toMatchObject({ did: 'Fill selection' });
  const photo = await callTool(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  });
  expect(JSON.stringify(photo.data.layers)).toContain('layer:path');
  const [kept, hole, outside] = await colorsAt(page, [
    [0.05, 0.05],
    [0.2, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(kept, GREEN)).toBe(true);
  expect(near(hole, WHITE)).toBe(true);
  expect(near(outside, WHITE)).toBe(true);
});

test('Edit › Stroke draws a line along the selection’s edge, inside or outside', async ({
  page,
}) => {
  await canvas(page);
  // 100–300 px across, 75–225 down.
  await select(page, { kind: 'rect', xy: [0.25, 0.25, 0.5, 0.5] });
  const outside = await use(page, {
    action: 'stroke',
    amount: 20,
    color: '#00ff00',
    location: 'outside',
  });
  expect(outside.data).toMatchObject({ did: 'Stroke' });
  const [beyond, within, middle, far] = await colorsAt(page, [
    [0.225, 0.5],
    [0.275, 0.5],
    [0.5, 0.5],
    [0.1, 0.5],
  ]);
  expect(near(beyond, GREEN)).toBe(true);
  expect(near(within, WHITE)).toBe(true);
  expect(near(middle, WHITE)).toBe(true);
  expect(near(far, WHITE)).toBe(true);
  // The selection stays, to stroke again inside.
  await use(page, {
    action: 'stroke',
    amount: 20,
    color: '#0000ff',
    location: 'inside',
  });
  const [inner, centre] = await colorsAt(page, [
    [0.275, 0.5],
    [0.5, 0.5],
  ]);
  expect(near(inner, BLUE)).toBe(true);
  expect(near(centre, WHITE)).toBe(true);
});

test('Edit › Stroke of what a layer covers is a line round it, as wide as it is set after', async ({
  page,
}) => {
  await canvas(page);
  // A disc 100 px across in the middle.
  const disc = await shape(page, {
    shape: 'ellipse',
    fill: '#ff0000',
    strokeWidth: 0,
    placement: box(0.375, 1 / 3, 0.25, 1 / 3),
  });
  await select(page, { kind: 'layer', layerId: disc.layerId });
  const { data } = await use(page, {
    action: 'stroke',
    amount: 6,
    color: '#0000ff',
    location: 'outside',
  });
  const stepId = data.stepId as string;
  const read = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: stepId },
    'ask',
  );
  const { values } = read.data as {
    values: { path: { points: unknown[] }[]; strokeWidth: number };
  };
  expect(values.path.map(({ points }) => points.length)).toEqual([4]);
  expect(values.strokeWidth).toBeCloseTo(2);
  const across: [number, number][] = [
    [0.635, 0.5],
    [0.66, 0.5],
    [0.6, 0.5],
  ];
  const [on, beyond, within] = await colorsAt(page, across);
  expect(near(on, BLUE)).toBe(true);
  expect(near(beyond, WHITE)).toBe(true);
  expect(near(within, RED)).toBe(true);
  // Wider, after it was drawn.
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId,
      values: null,
      props: { 'layer.strokeWidth': 8 },
      name: null,
    },
    'auto',
  );
  const wider = await colorsAt(page, across);
  expect(near(wider[1], BLUE)).toBe(true);
  expect(near(wider[2], RED)).toBe(true);
});

test('Edit › Fill: a pattern in the selection, and a color mixed by mode and opacity', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 1, 1),
  });
  await select(page, { kind: 'rect', xy: [0, 0, 0.5, 1] });
  // Black at half opacity, multiplied: the red darkens to half.
  await use(page, {
    action: 'fill',
    color: '#000000',
    opacity: 50,
    blend: 'multiply',
  });
  const [half, kept] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(half, [128, 0, 0])).toBe(true);
  expect(near(kept, RED)).toBe(true);
  // A checkerboard of blue in the other half: blue there, red still here.
  await select(page, { kind: 'rect', xy: [0.5, 0, 0.5, 1] });
  const checks = await use(page, {
    action: 'fill',
    color: '#0000ff',
    pattern: 'checker',
  });
  const photo = await callTool(page, 'get_photo', {
    photoId: null,
    detail: checks.data.stepId,
  });
  expect(photo.data).toMatchObject({
    toolId: 'layer:pattern',
    values: { pattern: 'checker', color: '#0000ff' },
  });
  const right = await colorsAt(
    page,
    Array.from({ length: 20 }, (_, i) => [0.5 + (i + 0.5) / 40, 0.5]),
  );
  expect(right.some((color) => near(color, BLUE))).toBe(true);
  expect(right.every((color) => !near(color, [128, 0, 0]))).toBe(true);
  const [left] = await colorsAt(page, [[0.25, 0.5]]);
  expect(near(left, [128, 0, 0])).toBe(true);
});

test('the magic wand selects one color, and the selection masks a layer', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.5, 0, 0.5, 1),
  });
  // Pick the white half: contiguous, it stops at the red.
  await select(page, { kind: 'color', xy: [0.1, 0.5] });
  const blue = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:fill',
      values: { color: '#0000ff' },
      layerId: null,
    },
    'auto',
  );
  const masked = await use(page, {
    action: 'mask',
    ids: [blue.data.stepId as string],
  });
  expect(masked.data).toMatchObject({ did: 'Mask from selection' });
  const [left, right] = await colorsAt(page, [
    [0.2, 0.5],
    [0.8, 0.5],
  ]);
  expect(near(left, BLUE)).toBe(true);
  expect(near(right, RED)).toBe(true);
});

test('delete and copy work on pixels inside the selection, and undo brings them back', async ({
  page,
}) => {
  await canvas(page);
  const red = await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 1, 1),
  });
  const rasterized = await callTool(
    page,
    'layer',
    {
      photoId: null,
      id: red.stepId,
      action: 'rasterize',
      name: null,
      with: null,
    },
    'auto',
  );
  const pixels = rasterized.data.stepId as string;
  await select(page, { kind: 'rect', xy: [0, 0, 0.5, 1] });

  const copied = await use(page, { action: 'copy', ids: [pixels] });
  expect(copied.data).toMatchObject({ did: 'Copy selection to new layer' });
  const deleted = await use(page, { action: 'delete', ids: [pixels] });
  expect(deleted.data).toMatchObject({ did: 'Delete in selection' });
  // The copy above still covers the left half; hide it to see the cut.
  await callTool(
    page,
    'set_hidden',
    { photoId: null, id: copied.data.stepId as string, hidden: true },
    'auto',
  );
  const [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, WHITE)).toBe(true);
  expect(near(right, RED)).toBe(true);

  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  const [back] = await colorsAt(page, [[0.25, 0.5]]);
  expect(near(back, RED)).toBe(true);
});

test('color range selects the sampled color and a family, softly', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fill: '#d02020',
    placement: box(0, 0, 0.5, 1),
  });
  await shape(page, {
    shape: 'rect',
    fill: '#2040d0',
    placement: box(0.5, 0, 0.5, 1),
  });
  await select(page, { kind: 'range', colors: ['#d02020'] });
  await use(page, { action: 'fill', color: '#00ff00' });
  const [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, GREEN)).toBe(true);
  expect(near(right, [32, 64, 208])).toBe(true);
  // The blues family takes the right half.
  await select(page, { kind: 'range', range: 'blues' });
  await use(page, { action: 'fill', color: '#ffffff' });
  const [, blue] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(blue, WHITE)).toBe(true);
});

test('expand, contract and border change the selection before it is used', async ({
  page,
}) => {
  await canvas(page);
  await select(page, { kind: 'rect', xy: [0.3, 0.3, 0.4, 0.4] });
  // 300 px short side: 5 % is 15 px.
  await use(page, { action: 'expand', amount: 5 });
  await use(page, { action: 'fill', color: '#ff0000' });
  const [grown, far] = await colorsAt(page, [
    [0.275, 0.5],
    [0.2, 0.5],
  ]);
  expect(near(grown, RED)).toBe(true);
  expect(near(far, WHITE)).toBe(true);

  await select(page, { kind: 'rect', xy: [0.3, 0.3, 0.4, 0.4] });
  await use(page, { action: 'border', amount: 4 });
  await use(page, { action: 'fill', color: '#0000ff' });
  const [edge, middle] = await colorsAt(page, [
    [0.3, 0.5],
    [0.5, 0.5],
  ]);
  expect(near(edge, BLUE)).toBe(true);
  expect(near(middle, RED)).toBe(true);
});

test('Transform Selection turns and moves a marquee’s edge, still outlines', async ({
  page,
}) => {
  await canvas(page);
  // 80 × 60 px about (80, 60).
  await select(page, { kind: 'rect', xy: [0.1, 0.1, 0.2, 0.2] });
  const turned = await use(page, {
    action: 'transform',
    transform: { x: 0.5, rotate: 90 },
  });
  expect(turned.data).toMatchObject({
    did: 'Transform selection',
    area: { shapes: 'lasso' },
  });
  await use(page, { action: 'fill', color: '#00ff00' });
  // Now 60 × 80 px about (280, 60): x 250–310, y 20–100.
  const [tall, wide, was] = await colorsAt(page, [
    [0.7, 25 / 300],
    [245 / 400, 0.2],
    [0.2, 0.2],
  ]);
  expect(near(tall, GREEN), `${tall}`).toBe(true);
  expect(near(wide, WHITE), `${wide}`).toBe(true);
  expect(near(was, WHITE), `${was}`).toBe(true);
});

test('Transform Selection moves a magic-wand selection as a whole', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  // The red half, by its color, moved over the white half.
  await select(page, { kind: 'color', xy: [0.25, 0.5] });
  const moved = await use(page, {
    action: 'transform',
    transform: { x: 0.5 },
  });
  expect(moved.data).toMatchObject({
    area: { shapes: 'transformed selection' },
  });
  await use(page, { action: 'fill', color: '#0000ff' });
  const [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, RED), `${left}`).toBe(true);
  expect(near(right, BLUE), `${right}`).toBe(true);
});

test('quick selection runs to the edge of what was brushed, and a painted selection fills where painted', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'ellipse',
    fill: '#202020',
    placement: box(0.3, 0.2, 0.4, 0.6),
  });
  await select(page, {
    kind: 'quick',
    strokes: [{ points: [0.48, 0.5, 0.52, 0.5], size: 6, erase: null }],
  });
  await use(page, { action: 'fill', color: '#ff0000' });
  const [inside, outside] = await colorsAt(page, [
    [0.5, 0.25],
    [0.1, 0.1],
  ]);
  expect(near(inside, RED)).toBe(true);
  expect(near(outside, WHITE)).toBe(true);

  await select(page, {
    kind: 'paint',
    strokes: [{ points: [0.05, 0.9, 0.25, 0.9], size: 6, erase: null }],
  });
  await use(page, { action: 'fill', color: '#00ff00' });
  const [painted, not] = await colorsAt(page, [
    [0.15, 0.9],
    [0.15, 0.7],
  ]);
  expect(near(painted, GREEN)).toBe(true);
  expect(near(not, WHITE)).toBe(true);
});

test('grow takes in joined pixels of the same color, and refine keeps the inside', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  await select(page, { kind: 'rect', xy: [0.1, 0.1, 0.1, 0.1] });
  await use(page, { action: 'grow', amount: 10 });
  await use(page, {
    action: 'refine',
    amount: 1,
    refine: { contrast: 50 },
  });
  await use(page, { action: 'fill', color: '#0000ff' });
  const [grown, beyond] = await colorsAt(page, [
    [0.4, 0.9],
    [0.6, 0.5],
  ]);
  expect(near(grown, BLUE)).toBe(true);
  expect(near(beyond, WHITE)).toBe(true);
});

test('a channel’s light selects softly; saved, it loads back after a deselect', async ({
  page,
}) => {
  await canvas(page);
  // Black on the left, white on the right.
  await shape(page, {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0, 0.5, 1),
  });
  await select(page, { kind: 'channel', channel: 'luminosity' });
  const saved = await callTool(
    page,
    'channels',
    { photoId: null, action: 'save', id: null, name: 'Lights', how: null },
    'auto',
  );
  expect(saved.data.changed).toBe(true);
  // A second one keeps the first, as the window reads them.
  await select(page, { kind: 'rect', xy: [0, 0, 0.5, 0.5] });
  await callTool(
    page,
    'channels',
    { photoId: null, action: 'save', id: null, name: 'Box', how: null },
    'auto',
  );
  const read = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'auto',
  );
  expect(read.data.channels).toEqual([
    { id: 'channel-1', name: 'Lights' },
    { id: 'channel-2', name: 'Box' },
  ]);
  await use(page, { action: 'deselect' });
  await callTool(
    page,
    'channels',
    { photoId: null, action: 'load', id: 'channel-1', name: null, how: null },
    'auto',
  );
  await use(page, { action: 'fill', color: '#ff0000' });
  const [dark, light] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(dark, [0, 0, 0])).toBe(true);
  expect(near(light, RED)).toBe(true);
});

test('Calculations blends two channels into the selection or a new channel', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  await shape(page, {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.5, 0, 0.5, 1),
  });
  const calc = (args: Record<string, unknown>) =>
    callTool(
      page,
      'calculations',
      {
        photoId: null,
        source: 'red',
        sourceFrom: null,
        sourceInvert: null,
        onto: 'blue',
        ontoFrom: null,
        ontoInvert: null,
        blend: 'subtract',
        opacity: null,
        into: null,
        name: null,
        ...args,
      },
      'auto',
    );
  // Blue less red: the right half only.
  await calc({ into: 'selection' });
  await use(page, { action: 'fill', color: '#00ff00' });
  const [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, RED)).toBe(true);
  expect(near(right, GREEN)).toBe(true);
  // As a channel: listed, the selection as it was.
  const saved = await calc({ blend: 'screen', name: 'Both' });
  expect(saved.data.changed).toBe(true);
  const read = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'auto',
  );
  expect(read.data.channels).toEqual([{ id: 'channel-1', name: 'Both' }]);
});
