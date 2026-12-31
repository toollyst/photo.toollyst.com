import { keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, solidPhoto, stubCutoutModel, test } from '../../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  keepModels,
  near,
  openImage,
  output,
  start,
} from '../agent';
import { standInSubjectModel } from './subject-model';

/*
 * Product photos for a marketplace: the subject framed with an even margin,
 * on white, with a soft shadow under it, at the marketplace's size, the
 * same layers on every photo of a batch. The stand-in model calls the left
 * half of whatever picture it is shown the subject.
 */

const RED = [220, 40, 40];
const WHITE = [255, 255, 255];

/** A photo red from its left edge to `split` of its width, white past it; its id. */
async function halves(page: Page, width: number, height: number, split = 0.5) {
  const data = await page.evaluate(
    async ({ width, height, split }) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, width, height);
      context.fillStyle = 'rgb(220, 40, 40)';
      context.fillRect(0, 0, width * split, height);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      let text = '';
      for (const byte of new Uint8Array(await blob.arrayBuffer())) {
        text += String.fromCharCode(byte);
      }
      return btoa(text);
    },
    { width, height, split },
  );
  return openImage(page, {
    name: `product-${width}x${height}.png`,
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
}

/** Whether each color is near the one expected at its point. */
const expectColors = (colors: number[][], expected: number[][]) =>
  expect(colors.map((color, i) => near(color, expected[i], 6))).toEqual(
    expected.map(() => true),
  );

test('the subject is centred in a square with the margin on every side', async ({
  page,
}) => {
  await stubCutoutModel(page);
  await start(page);
  await halves(page, 400, 300);
  await addLayer(page, 'layer:framing', { margin: 10 });
  // 300 px of subject is 80% of the side: a 375 px square, the subject from
  // 87.5 to 287.5 across and 37.5 to 337.5 down.
  const framed = await output(page, [
    [0.5, 0.5],
    [0.2, 0.5],
    [0.26, 0.5],
    [0.74, 0.5],
    [0.8, 0.5],
    [0.5, 0.07],
    [0.5, 0.12],
    [0.5, 0.93],
  ]);
  expect(framed).toMatchObject({ width: 375, height: 375 });
  expectColors(
    framed.pixels.map((pixel) => pixel.slice(0, 3)),
    [RED, WHITE, RED, RED, WHITE, WHITE, RED, WHITE],
  );
});

test('a low subject stands on the bottom margin', async ({ page }) => {
  // A 4:1 photo: the model sees it in a view and again closer round the
  // subject, so it answers from what it is shown (the red cells), as the
  // real one does, not by the half of each view.
  await standInSubjectModel(page);
  await keepModels(page, keptItem('cutout'));
  await start(page);
  await halves(page, 400, 100);
  // A 200 × 100 px subject in a 250 px square: 25 px on the sides.
  const { stepId } = await addLayer(page, 'layer:framing', { margin: 10 });
  const points: [number, number][] = [
    [0.25, 0.4],
    [0.25, 0.85],
  ];
  expectColors(await colorsAt(page, points), [RED, WHITE]);
  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: { align: 'bottom' },
    props: null,
  });
  expectColors(await colorsAt(page, points), [WHITE, RED]);
});

test('framing, sizing and a white background frame each photo of a batch by its own subject, at 2000 px', async ({
  page,
}) => {
  await stubCutoutModel(page);
  await start(page);
  const wide = await halves(page, 2400, 1800);
  const tall = await halves(page, 1600, 2400);
  // Amazon's square: framed by the subject, at 2000 × 2000, never enlarged;
  // then the background white with a shadow, saved as a JPEG.
  await addLayer(page, 'layer:framing', { aspect: '2000:2000' }, null, wide);
  await addLayer(
    page,
    'layer:resize',
    {
      mode: 'exact',
      fill: 'stretch',
      width: 2000,
      height: 2000,
      enlarge: false,
    },
    null,
    wide,
  );
  await addLayer(
    page,
    'layer:cutout',
    { background: 'color', color: '#ffffff', shadow: 50 },
    null,
    wide,
  );
  await addLayer(
    page,
    'layer:encode',
    { format: 'image/jpeg', quality: 92 },
    null,
    wide,
  );
  const copied = await call(page, 'copy_to_all_photos', { photoId: wide });
  expect(copied.photos).toEqual([
    expect.objectContaining({ photoId: tall, changed: true }),
  ]);

  // Each subject fills 85% of its square's height (a 7.5% margin), so the
  // wide one is 57% of the width and the tall one 28%: both centred. (The
  // stand-in model then calls the left half of the square the subject, so
  // the background is whitened from the middle on.)
  const first = await output(
    page,
    [
      [0.2, 0.5],
      [0.23, 0.5],
      [0.45, 0.5],
      [0.3, 0.06],
      [0.3, 0.09],
      [0.3, 0.94],
    ],
    wide,
  );
  expect(first).toMatchObject({
    width: 2000,
    height: 2000,
    mimeType: 'image/jpeg',
  });
  expectColors(
    first.pixels.map((pixel) => pixel.slice(0, 3)),
    [WHITE, RED, RED, WHITE, RED, WHITE],
  );

  const second = await output(
    page,
    [
      [0.34, 0.5],
      [0.37, 0.5],
      [0.45, 0.5],
      [0.45, 0.06],
      [0.45, 0.09],
    ],
    tall,
  );
  expect(second).toMatchObject({ width: 2000, height: 2000 });
  expectColors(
    second.pixels.map((pixel) => pixel.slice(0, 3)),
    [WHITE, RED, RED, WHITE, RED],
  );
});

test('a cutout casts a soft shadow under the subject', async ({ page }) => {
  await stubCutoutModel(page);
  await start(page);
  await openImage(page, solidPhoto('product.png', 400, 300, [29, 78, 216]));
  // The subject (the left half) stands on the bottom edge; a shadow twice
  // its width shows past its right side.
  const { stepId } = await addLayer(page, 'layer:cutout', {
    background: 'color',
    color: '#ffffff',
    shadow: 100,
    shadowSize: 200,
  });
  const points: [number, number][] = [
    [0.55, 0.99],
    [0.55, 0.5],
  ];
  const [foot, above] = await colorsAt(page, points);
  expect(Math.max(...foot)).toBeLessThan(230);
  expect(near(above, WHITE)).toBe(true);

  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: { shadow: 0 },
    props: null,
  });
  const [bare] = await colorsAt(page, points);
  expect(near(bare, WHITE)).toBe(true);
});

test('a refined cutout snaps its edge to the photo’s', async ({ page }) => {
  await stubCutoutModel(page);
  await start(page);
  // The model calls the left half the subject; the red thing ends a little
  // before it, and what the model kept past it is the white ground.
  await halves(page, 400, 200, 0.49);
  const { stepId } = await addLayer(page, 'layer:cutout', {
    background: 'color',
    color: '#1d4ed8',
  });
  const points: [number, number][] = [
    [0.25, 0.5],
    [0.495, 0.5],
  ];
  const [, kept] = await colorsAt(page, points);
  expect(near(kept, WHITE, 12)).toBe(true);

  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: { refine: 3 },
    props: null,
  });
  // Inside, the subject stays; past the photo's edge the ground goes.
  const [inside, edge] = await colorsAt(page, points);
  expect(near(inside, RED, 6)).toBe(true);
  expect(kept[0] - edge[0]).toBeGreaterThan(40);
});

test('a defringed cutout loses the old background round its edge', async ({
  page,
}) => {
  await stubCutoutModel(page);
  await start(page);
  // Red, with a brown rim of the old background just inside the half the
  // model calls the subject.
  const data = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(400, 200);
    const context = canvas.getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 400, 200);
    context.fillStyle = 'rgb(220, 40, 40)';
    context.fillRect(0, 0, 192, 200);
    context.fillStyle = 'rgb(120, 80, 40)';
    context.fillRect(192, 0, 8, 200);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    let text = '';
    for (const byte of new Uint8Array(await blob.arrayBuffer())) {
      text += String.fromCharCode(byte);
    }
    return btoa(text);
  });
  await openImage(page, {
    name: 'rimmed.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
  const { stepId } = await addLayer(page, 'layer:cutout', {
    background: 'color',
    color: '#ffffff',
  });
  const rim: [number, number][] = [[0.49, 0.5]];
  const [before] = await colorsAt(page, rim);
  expect(near(before, [120, 80, 40], 20)).toBe(true);

  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: { defringe: 12 },
    props: null,
  });
  const [after] = await colorsAt(page, rim);
  expect(near(after, RED, 20)).toBe(true);
});
