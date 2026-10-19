import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  decode,
  exported,
  newCanvas,
  type Point,
  setValues,
  start,
} from './agent';

/*
 * Illustrator's area type and threaded text: wrapped text inside a shape
 * of its own, and on into more boxes when its own is full; what does not
 * fit is overset, and check says so.
 */

const STORY = Array.from({ length: 60 }, () => 'flow').join(' ');

/** How many of a grid of points in a 0–1 rect of the finished picture are dark. */
async function inkIn(
  page: Page,
  [x, y, width, height]: [number, number, number, number],
) {
  const points: Point[] = [];
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 24; j++) {
      points.push([
        x + ((i + 0.5) / 24) * width,
        y + ((j + 0.5) / 24) * height,
      ]);
    }
  }
  const { pixels } = await decode(page, await exported(page), points);
  return pixels.filter((pixel) => pixel[0] < 128).length;
}

const layer = (page: Page, id: string, action: string, other: string | null) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action,
    with: other ? [other] : null,
    name: null,
  });

test('threaded text runs on into its next box, and back', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const text = await addLayer(page, 'layer:text', {
    text: STORY,
    color: '#000000',
    size: 8,
    position: 'free',
    fit: 'wrap',
    placement: box(0.05, 0.05, 0.4, 0.3),
  });
  const next = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: 'transparent',
    placement: box(0.55, 0.05, 0.4, 0.9),
  });
  const second: [number, number, number, number] = [0.55, 0.05, 0.4, 0.9];
  await layer(page, text.stepId as string, 'thread', next.stepId as string);
  expect(await inkIn(page, second)).toBeGreaterThan(20);
  // Lines stay in the first box: none drawn below it.
  expect(await inkIn(page, [0.05, 0.4, 0.4, 0.55])).toBe(0);

  await layer(page, text.stepId as string, 'unthread', null);
  expect(await inkIn(page, second)).toBe(0);
});

test('area type wraps inside its shape; check says what is overset', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const text = await addLayer(page, 'layer:text', {
    text: STORY,
    color: '#000000',
    size: 4,
  });
  const circle = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  await layer(page, text.stepId as string, 'in_shape', circle.stepId as string);
  // Letters in the middle of the circle, none in the box's corners.
  expect(await inkIn(page, [0.3, 0.3, 0.4, 0.4])).toBeGreaterThan(20);
  expect(await inkIn(page, [0.1, 0.1, 0.1, 0.1])).toBe(0);
  expect(await inkIn(page, [0.8, 0.8, 0.1, 0.1])).toBe(0);

  // Larger, it no longer fits: overset letters, said by check.
  await setValues(page, text.stepId as string, { size: 14 });
  const checked = JSON.stringify(
    await call(page, 'check', { photoId: null }, 'ask'),
  );
  expect(checked).toContain('"overset"');
});
