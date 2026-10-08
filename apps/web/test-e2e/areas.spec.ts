import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  outputPixels,
  stubPaper,
  test,
  ui,
} from './fixtures';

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
  await expect(ui(page).photoRows).toHaveCount(1);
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
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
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
      ...args,
    },
    'auto',
  );

const use = (page: Page, args: Record<string, unknown>) =>
  callTool(
    page,
    'selection',
    { photoId: null, ids: null, amount: null, color: null, ...args },
    'auto',
  );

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
      strength: null,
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
