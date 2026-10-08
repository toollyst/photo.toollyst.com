import type { Page } from '@playwright/test';

import { callTool, expect, test, ui } from './fixtures';

/*
 * Zoom and pan in the Pro canvas, as in Photoshop: the keys, ⌘-scroll,
 * scrolling and Space. Handles and rulers stay on the picture at any zoom.
 * The stage's `data-zoom` is the scale shown (1 is 100%).
 */

const BOX = { x: 0.3, y: 0.3, width: 0.2, height: 0.2, rotation: 0 };

/** A blank 1000 × 800 canvas with a selected rectangle on it. */
async function canvasWithShape(page: Page) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 1000,
    height: 800,
    background: '#ffffff',
    name: null,
    pages: null,
    gap: null,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: { placement: BOX, fill: '#ff0000' },
      layerId: null,
    },
    'auto',
  );
  await expect(shapeBox(page)).toBeVisible();
}

const shapeBox = (page: Page) =>
  ui(page).canvas.getByRole('button', { name: /^Shape box/ });
const stage = (page: Page) => ui(page).canvas.locator('[data-zoom]');
const zoomOf = async (page: Page) =>
  Number(await stage(page).getAttribute('data-zoom'));

/** Leaves the keyboard to the page, as after a click on the canvas. */
const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

/** The shape's stored box, from the document. */
async function placement(page: Page) {
  const photo = (
    await callTool(page, 'get_photo', { photoId: null, detail: 'layers' })
  ).data;
  const match = JSON.stringify(photo).match(
    /"placement":\{"x":(-?[\d.e-]+),"y":(-?[\d.e-]+)/,
  );
  if (!match) throw new Error('no placement');
  return { x: Number(match[1]), y: Number(match[2]) };
}

/** 200%: ⌘1, then two levels up (150%, 200%). */
async function zoom200(page: Page) {
  await blur(page);
  await page.keyboard.press('ControlOrMeta+Digit1');
  await page.keyboard.press('ControlOrMeta+Equal');
  await page.keyboard.press('ControlOrMeta+Equal');
  await expect(stage(page)).toHaveAttribute('data-zoom', '2');
}

test('⌘+, ⌘−, ⌘0 and ⌘1 zoom the canvas', async ({ page }) => {
  await canvasWithShape(page);
  const fit = await zoomOf(page);
  expect(fit).toBeLessThan(1);
  await blur(page);
  await page.keyboard.press('ControlOrMeta+Digit1');
  await expect(stage(page)).toHaveAttribute('data-zoom', '1');
  await page.keyboard.press('ControlOrMeta+Equal');
  await expect(stage(page)).toHaveAttribute('data-zoom', '1.5');
  await page.keyboard.press('ControlOrMeta+Minus');
  await page.keyboard.press('ControlOrMeta+Minus');
  await expect(stage(page)).toHaveAttribute('data-zoom', '0.6667');
  await page.keyboard.press('ControlOrMeta+Digit0');
  await expect(stage(page)).toHaveAttribute('data-zoom', String(fit));
});

test('at 200% a dragged box lands where the pointer puts it, and the rulers follow', async ({
  page,
}) => {
  await canvasWithShape(page);
  await zoom200(page);
  const box = await shapeBox(page).boundingBox();
  if (!box) throw new Error('no box');
  // 20% of 1000 px, twice over.
  expect(Math.round(box.width)).toBe(400);
  // The ruler marks the box where it is drawn.
  const mark = await page
    .getByTestId('rulers')
    .locator('svg')
    .first()
    .locator('rect')
    .boundingBox();
  expect(Math.abs((mark?.x ?? 0) - box.x)).toBeLessThan(1.5);

  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 100, from.y + 60, { steps: 5 });
  await page.mouse.up();
  // 100 screen px at 200% is 50 image px: 5% of 1000.
  await expect
    .poll(async () => Math.round((await placement(page)).x * 1000))
    .toBe(350);
  expect(Math.round((await placement(page)).y * 800)).toBe(240 + 30);
});

test('scrolling and Space-dragging move around a zoomed photo', async ({
  page,
}) => {
  await canvasWithShape(page);
  await zoom200(page);
  const before = await shapeBox(page).boundingBox();
  if (!before) throw new Error('no box');
  // Its middle: at 200% the box's top can reach past the stage's.
  await page.mouse.move(
    before.x + before.width / 2,
    before.y + before.height / 2,
  );
  await page.mouse.wheel(0, 120);
  await expect
    .poll(async () => Math.round((await shapeBox(page).boundingBox())?.y ?? 0))
    .toBe(Math.round(before.y - 120));

  // Space held: the hand, over everything on the photo.
  const now = await shapeBox(page).boundingBox();
  if (!now) throw new Error('no box');
  await blur(page);
  await page.keyboard.down('Space');
  await expect(page.getByTestId('stage-hand')).toBeVisible();
  const middle = { x: now.x + now.width / 2, y: now.y + now.height / 2 };
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x - 80, middle.y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);
  await expect
    .poll(async () => Math.round((await shapeBox(page).boundingBox())?.x ?? 0))
    .toBe(Math.round(now.x - 80));
  // The shape itself never moved.
  expect(await placement(page)).toEqual({ x: 0.3, y: 0.3 });
});

test('⌘-scroll zooms toward the pointer', async ({ page }) => {
  await canvasWithShape(page);
  const before = await shapeBox(page).boundingBox();
  if (!before) throw new Error('no box');
  const fit = await zoomOf(page);
  await page.mouse.move(before.x, before.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -40);
  await page.keyboard.up('Control');
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(fit);
  // The corner under the pointer stays under it.
  const after = await shapeBox(page).boundingBox();
  expect(Math.abs((after?.x ?? 0) - before.x)).toBeLessThan(1.5);
  expect(Math.abs((after?.y ?? 0) - before.y)).toBeLessThan(1.5);
  expect(after?.width ?? 0).toBeGreaterThan(before.width);
});

test('each photo keeps its own zoom for the visit', async ({ page }) => {
  await canvasWithShape(page);
  const first = (await callTool(page, 'list_photos', {})).data.editing;
  await zoom200(page);
  await callTool(page, 'new_canvas', {
    width: 600,
    height: 400,
    background: '#000000',
    name: null,
    pages: null,
    gap: null,
  });
  await expect(ui(page).photoRows).toHaveCount(2);
  await expect(stage(page)).not.toHaveAttribute('data-zoom', '2');
  await callTool(page, 'show', { what: 'photo', photoId: first }, 'auto');
  await expect(stage(page)).toHaveAttribute('data-zoom', '2');
});
