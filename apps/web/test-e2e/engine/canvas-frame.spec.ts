import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  pixelPng,
  solidPhoto,
  stubPaper,
  test,
} from '../fixtures';
import { call, exported, openImage, photoOf, pngSize, start } from './agent';

/*
 * RT-184: a large photo is edited on a 2048 px preview, and the worker
 * draws an edit a while after it is made. What writes pixels (Reveal All,
 * a page fitted, trim marks, a flow's outline) reads the canvas the
 * document says, at full size, not the picture last drawn: an agent's
 * script crops and reveals in one go, before the crop is drawn. A Trim,
 * whose size only drawing tells, is waited for.
 */

const W = 6000;
const H = 4000;

/** A 24 MP photo, one color (made in a moment). */
const large = () => solidPhoto('large.png', W, H, [200, 120, 60]);

/** One script, as an agent that changes photos directly sends it; what it returned. */
async function run(page: Page, code: string) {
  const done = await callTool(
    page,
    'run',
    { code, timeoutSeconds: 120 },
    'auto',
  );
  expect(done.isError, done.text).toBeFalsy();
  return done.data.value as Record<string, unknown>;
}

/** A red rectangle from the middle to 10% past the right and bottom edges. */
const OVERHANGING = `{ toolId: 'layer:shape', photoId: null, layerId: null,
  values: { shape: 'rect', fill: '#ff0000',
    placement: { x: 0.5, y: 0.5, width: 0.6, height: 0.6, rotation: 0 } } }`;

const REVEAL = `{ photoId: null, width: null, height: null, anchor: null,
  color: null, fill: null, reveal: true }`;

/** Where the shape draws, in whole pixels of a `width` × `height` canvas (as fit and marks measure). */
const artOn = (width: number, height: number) => ({
  left: Math.floor(width * 0.5 + 0.05),
  top: Math.floor(height * 0.5 + 0.05),
  right: Math.ceil(width * 1.1 - 0.05),
  bottom: Math.ceil(height * 1.1 - 0.05),
});

/** Within a pixel or two: a box's 0–1 values are kept to a few places. */
const expectPx = (actual: number, wanted: number) =>
  expect(Math.abs(actual - wanted)).toBeLessThanOrEqual(2);

test('a crop and Reveal All in one script grow the cropped canvas at full size', async ({
  page,
}) => {
  test.slow();
  await start(page);
  await openImage(page, large());
  const canvas = await run(
    page,
    `
      await photo.addLayer({ toolId: 'layer:crop', photoId: null, layerId: null,
        values: { area: { x: 0, y: 0, width: 0.5, height: 0.75 } } });
      await photo.addLayer(${OVERHANGING});
      return (await photo.canvasSize(${REVEAL})).canvas;
    `,
  );
  // Cropped to 3000 × 3000; the shape reaches 10% past it.
  expect(canvas).toEqual({ width: 3300, height: 3300 });
  expect(pngSize((await exported(page)).bytes)).toEqual({
    width: 3300,
    height: 3300,
  });
});

for (const [name, values, size] of [
  [
    'resized to 37%',
    `{ toolId: 'layer:resize', photoId: null, layerId: null,
      values: { mode: 'scale', scale: 37 } }`,
    { width: 2220, height: 1480 },
  ],
  [
    'turned 90° and tilted 3.3° on a grown canvas',
    `{ toolId: 'layer:transform', photoId: null, layerId: null,
      values: { rotate: 90, angle: 3.3, edges: 'expand' } }`,
    { width: 4339, height: 6220 },
  ],
] as const) {
  test(`once ${name}, a page and trim marks are in full-size pixels`, async ({
    page,
  }) => {
    test.slow();
    await start(page);
    await openImage(page, large());
    const done = await run(
      page,
      `
        await photo.addLayer(${values});
        const { stepId } = await photo.addLayer(${OVERHANGING});
        const added = await photo.artboards({ photoId: null, action: 'add',
          which: null, name: null, rect: null, gap: 100, art: null });
        const fitted = await photo.artboards({ photoId: null, action: 'fit',
          which: 0, name: null, rect: null, gap: null, art: [stepId] });
        const marks = await photo.pathOps({ photoId: null, stepId,
          action: 'trim_marks', guides: null, distance: null, join: null,
          tolerance: null, columns: null, rows: null, highlight: null,
          at: null, color: null, width: null, japanese: null });
        return { added, fitted, marks: marks.stepId };
      `,
    );
    const { width, height } = size;
    // The canvas as it was is the first page; a second beside it, 100 apart.
    const wide = { width: width * 2 + 100, height };
    expect(done.added).toMatchObject({
      canvas: wide,
      artboards: [
        { x: 0, y: 0, width, height },
        { x: width + 100, y: 0 },
      ],
    });
    // The first page round the shape, kept on the canvas.
    const art = artOn(width, height);
    const [fitted] = (done.fitted as { artboards: Record<string, number>[] })
      .artboards;
    expectPx(fitted.x, art.left);
    expectPx(fitted.y, art.top);
    expectPx(fitted.width, art.right - art.left);
    expectPx(fitted.height, height - art.top);
    // Marks 24 px long, 8 px off the art's corners (a quarter and a
    // twelfth of an inch at 96 px an inch).
    const { placement } = (await photoOf(page, null, done.marks as string))
      .values as {
      placement: { x: number; y: number; width: number; height: number };
    };
    expectPx(placement.x * wide.width, art.left - 32);
    expectPx(placement.y * wide.height, art.top - 32);
    expectPx((placement.x + placement.width) * wide.width, art.right + 32);
    expectPx((placement.y + placement.height) * wide.height, art.bottom + 32);
  });
}

test('a trim and Reveal All in one script wait for the trim to be drawn', async ({
  page,
}) => {
  test.slow();
  await start(page);
  // White round a red block of 2000 × 1200: Trim by the top left pixel's
  // color keeps the block.
  const framed = pixelPng(3000, 2000, (x, y) =>
    x >= 500 && x < 2500 && y >= 400 && y < 1600
      ? [220, 30, 30]
      : [255, 255, 255],
  );
  await openImage(page, {
    name: 'framed.png',
    mimeType: 'image/png',
    buffer: framed,
  });
  const canvas = await run(
    page,
    `
      await photo.addLayer({ toolId: 'layer:trim', photoId: null, layerId: null,
        values: { by: 'top-left' } });
      await photo.addLayer(${OVERHANGING});
      return (await photo.canvasSize(${REVEAL})).canvas;
    `,
  );
  expect(canvas).toEqual({ width: 2200, height: 1320 });
  expect(pngSize((await exported(page)).bytes)).toEqual({
    width: 2200,
    height: 1320,
  });
});

test('a proposed crop is the canvas a proposing agent’s flow works on', async ({
  page,
}) => {
  test.slow();
  await stubPaper(page);
  await start(page);
  await openImage(page, large());
  const propose = (name: string, args: Record<string, unknown>) =>
    call(page, name, args, 'propose');
  // Proposed, not applied: the photo itself is still 6000 × 4000.
  await propose('add_layer', {
    photoId: null,
    layerId: null,
    toolId: 'layer:crop',
    values: { area: { x: 0, y: 0, width: 0.5, height: 0.75 } },
  });
  const { stepId } = await propose('add_layer', {
    photoId: null,
    layerId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    },
  });
  // Grown by 10% of the shorter side: 300 px of the 3000 × 3000 crop on
  // each side, the same share across as down (on the 6000 × 4000 photo it
  // would be 400 px, a fifteenth across and a tenth down).
  const grown = await propose('path_ops', {
    photoId: null,
    stepId,
    action: 'offset',
    distance: 10,
    join: 'miter',
    guides: null,
    tolerance: null,
    columns: null,
    rows: null,
    highlight: null,
    at: null,
    color: null,
    width: null,
    japanese: null,
  });
  const read = await call(
    page,
    'get_photo',
    { photoId: null, detail: grown.stepId },
    'propose',
  );
  const { placement } = read.values as {
    placement: { x: number; y: number; width: number; height: number };
  };
  expect(placement.x).toBeCloseTo(0.15, 2);
  expect(placement.y).toBeCloseTo(0.15, 2);
  expect(placement.width).toBeCloseTo(0.7, 2);
  expect(placement.height).toBeCloseTo(0.7, 2);
});
