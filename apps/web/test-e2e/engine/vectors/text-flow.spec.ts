import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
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
} from '../agent';

/*
 * Illustrator's area type and threaded text: wrapped text inside a shape
 * of its own, and on into more boxes when its own is full; what does not
 * fit is overset, and check says so. And Text Wrap: a layer above pushes
 * the text aside.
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

test('vertical threaded text fills its box in columns, right to left, then the next', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const text = await addLayer(page, 'layer:text', {
    text: STORY,
    color: '#000000',
    size: 8,
    position: 'free',
    fit: 'wrap',
    orientation: 'vertical',
    placement: box(0.05, 0.05, 0.4, 0.9),
  });
  const next = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: 'transparent',
    placement: box(0.55, 0.05, 0.4, 0.9),
  });
  await layer(page, text.stepId as string, 'thread', next.stepId as string);
  // Its own box full, right to left; the rest in the next.
  expect(await inkIn(page, [0.3, 0.05, 0.15, 0.9])).toBeGreaterThan(20);
  expect(await inkIn(page, [0.05, 0.05, 0.1, 0.9])).toBeGreaterThan(20);
  expect(await inkIn(page, [0.8, 0.05, 0.15, 0.9])).toBeGreaterThan(20);
  // Nothing drawn between the boxes.
  expect(await inkIn(page, [0.46, 0.05, 0.08, 0.9])).toBe(0);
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

test('text wraps around a layer above it, on both sides, until it is released', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:text', {
    text: STORY,
    color: '#000000',
    size: 6,
    position: 'free',
    fit: 'wrap',
    placement: box(0.05, 0.05, 0.9, 0.9),
  });
  // An unseen box in the middle: it draws nothing, so the ink is the text's.
  const ball = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: 'transparent',
    placement: box(0.4, 0.3, 0.2, 0.4),
  });
  const middle: [number, number, number, number] = [0.42, 0.33, 0.16, 0.34];
  expect(await inkIn(page, middle)).toBeGreaterThan(10);
  await layer(page, ball.stepId as string, 'wrap', null);
  expect(await inkIn(page, middle)).toBe(0);
  // The lines go on past it: ink both sides of it.
  expect(await inkIn(page, [0.1, 0.35, 0.25, 0.3])).toBeGreaterThan(10);
  expect(await inkIn(page, [0.65, 0.35, 0.25, 0.3])).toBeGreaterThan(10);
  // Moved to the top left, the text follows it.
  await setValues(page, ball.stepId as string, {
    placement: box(0.05, 0.05, 0.2, 0.3),
  });
  const corner: [number, number, number, number] = [0.07, 0.08, 0.16, 0.24];
  expect(await inkIn(page, middle)).toBeGreaterThan(10);
  expect(await inkIn(page, corner)).toBe(0);
  await layer(page, ball.stepId as string, 'unwrap', null);
  expect(await inkIn(page, corner)).toBeGreaterThan(10);
});

test('check sees the lines wrapped around a layer, not their box under it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const story = await addLayer(page, 'layer:text', {
    text: STORY,
    color: '#000000',
    size: 6,
    position: 'free',
    fit: 'wrap',
    placement: box(0.05, 0.05, 0.9, 0.9),
  });
  const ball = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#e39b3f',
    placement: box(0.4, 0.3, 0.2, 0.4),
  });
  const overlaps = async () => {
    const checked = (await call(page, 'check', { photoId: null })) as {
      findings: { issue: string; ids?: string[] }[];
    };
    return checked.findings.filter(
      (finding) =>
        finding.issue === 'overlap' &&
        finding.ids?.includes(story.stepId as string) &&
        finding.ids?.includes(ball.stepId as string),
    );
  };
  // The text under it: they overlap.
  expect(await overlaps()).toHaveLength(1);
  // Wrapped, the lines go round it: nothing of the text is under it.
  await layer(page, ball.stepId as string, 'wrap', null);
  expect(await overlaps()).toHaveLength(0);
});

test('area type options cut the box into columns, lines leaving the gutter clear', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const text = await addLayer(page, 'layer:text', {
    text: STORY,
    color: '#000000',
    size: 8,
    position: 'free',
    fit: 'wrap',
    placement: box(0.05, 0.05, 0.9, 0.9),
  });
  const gutter: [number, number, number, number] = [0.46, 0.05, 0.08, 0.3];
  expect(await inkIn(page, gutter)).toBeGreaterThan(0);
  // Two columns, three font sizes (48 px) apart: too many lines for one.
  await setValues(page, text.stepId as string, {
    areaColumns: 2,
    areaGutter: 300,
  });
  expect(await inkIn(page, gutter)).toBe(0);
  // The second column starts at the top again.
  expect(await inkIn(page, [0.6, 0.05, 0.35, 0.15])).toBeGreaterThan(10);
});

test('area type sits its lines at the bottom of the box, or its first baseline lower', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const text = await addLayer(page, 'layer:text', {
    text: 'flow flow',
    color: '#000000',
    size: 10,
    position: 'free',
    fit: 'wrap',
    placement: box(0.05, 0.05, 0.9, 0.9),
  });
  const top: [number, number, number, number] = [0.05, 0.05, 0.9, 0.2];
  const bottom: [number, number, number, number] = [0.05, 0.75, 0.9, 0.2];
  expect(await inkIn(page, top)).toBeGreaterThan(10);
  expect(await inkIn(page, bottom)).toBe(0);
  await setValues(page, text.stepId as string, { areaAlign: 'bottom' });
  expect(await inkIn(page, top)).toBe(0);
  expect(await inkIn(page, bottom)).toBeGreaterThan(10);
  // From the top again, the first baseline a fixed four font sizes down.
  await setValues(page, text.stepId as string, {
    areaAlign: 'top',
    areaBaseline: 'fixed',
    areaBaselineMin: 400,
  });
  expect(await inkIn(page, top)).toBe(0);
  expect(await inkIn(page, [0.05, 0.25, 0.9, 0.2])).toBeGreaterThan(10);
});
