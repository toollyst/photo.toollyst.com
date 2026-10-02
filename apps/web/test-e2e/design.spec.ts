import type { Page } from '@playwright/test';

import { callTool, expect, outputPixels, test, ui } from './fixtures';

/*
 * Composing on a blank canvas, as a person or an agent: shapes beyond
 * rectangles, gradient fills and outlines. The checks read the output.
 */

const BOX = { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 };

async function canvas(page: Page) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 400,
    background: '#ffffff',
    name: null,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
}

const shape = (page: Page, values: Record<string, unknown>) =>
  callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: { placement: BOX, fill: '#ff0000', ...values },
      layerId: null,
    },
    'auto',
  );

async function pixels(page: Page, points: [number, number][]) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
}

const red = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
const white = ([r, g, b]: number[]) => r > 230 && g > 230 && b > 230;

test('a star fills its middle and leaves its box’s corners', async ({
  page,
}) => {
  await canvas(page);
  await shape(page, { shape: 'star', points: 5, depth: 50 });
  const [middle, corner] = await pixels(page, [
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
  let [middle, above] = await pixels(page, [
    [0.4, 0.5],
    [0.3, 0.3],
  ]);
  expect(red(middle)).toBe(true);
  // Above the shaft, behind the head: the canvas.
  expect(white(above)).toBe(true);

  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  await shape(page, { shape: 'bubble', radius: 10 });
  [middle, above] = await pixels(page, [
    [0.5, 0.4],
    // Below the body on the right: no tail there.
    [0.7, 0.72],
  ]);
  expect(red(middle)).toBe(true);
  expect(white(above)).toBe(true);

  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  await shape(page, { shape: 'polygon', points: 6 });
  [middle] = await pixels(page, [[0.5, 0.5]]);
  expect(red(middle)).toBe(true);
});

test('a gradient fill runs from one color to the other', async ({ page }) => {
  await canvas(page);
  await shape(page, {
    shape: 'rect',
    fillStyle: 'gradient',
    fillEnd: '#0000ff',
    fillAngle: 0,
    strokeWidth: 1,
    dash: 'dashed',
  });
  const [left, right] = await pixels(page, [
    [0.3, 0.5],
    [0.7, 0.5],
  ]);
  expect(left[0]).toBeGreaterThan(left[2]);
  expect(right[2]).toBeGreaterThan(right[0]);
});
