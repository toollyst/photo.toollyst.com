import type { Page } from '@playwright/test';

import { callTool, expect, test, ui } from './fixtures';

/*
 * Zoom and pan in the Pro canvas, as in Photoshop: the keys, the status
 * bar's level, scrolling, Space and the hand, the magnifier. Handles and
 * rulers stay on the picture at any zoom.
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
const level = (page: Page) => ui(page).canvas.getByTestId('zoom-level');

/** Leaves the keyboard to the page, as after a click on the canvas. */
const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

/** The shape's stored box, from the document. */
async function placement(page: Page) {
  const photo = (await callTool(page, 'get_photo', { photoId: null })).data;
  const match = JSON.stringify(photo).match(
    /"placement":\{"x":(-?[\d.e-]+),"y":(-?[\d.e-]+)/,
  );
  if (!match) throw new Error('no placement');
  return { x: Number(match[1]), y: Number(match[2]) };
}

async function zoomTo(page: Page, name: string) {
  await level(page).click();
  await page.getByRole('menuitem', { name }).click();
  await expect(level(page)).toHaveText(name);
}

test('⌘+, ⌘−, ⌘0 and ⌘1 zoom, and the status bar shows the level', async ({
  page,
}) => {
  await canvasWithShape(page);
  const fit = await zoomOf(page);
  expect(fit).toBeLessThan(1);
  await blur(page);
  await page.keyboard.press('ControlOrMeta+Digit1');
  await expect(stage(page)).toHaveAttribute('data-zoom', '1');
  await expect(level(page)).toHaveText('100%');
  await page.keyboard.press('ControlOrMeta+Equal');
  await expect(level(page)).toHaveText('150%');
  await page.keyboard.press('ControlOrMeta+Minus');
  await page.keyboard.press('ControlOrMeta+Minus');
  await expect(level(page)).toHaveText('67%');
  await page.keyboard.press('ControlOrMeta+Digit0');
  await expect(stage(page)).toHaveAttribute('data-zoom', String(fit));

  // The buttons and the menu do the same.
  await ui(page).canvas.getByRole('button', { name: 'Zoom in' }).click();
  expect(await zoomOf(page)).toBeGreaterThan(fit);
  await zoomTo(page, '200%');
  await expect(stage(page)).toHaveAttribute('data-zoom', '2');
  await level(page).click();
  await page.getByRole('menuitem', { name: 'Fit on screen' }).click();
  await expect(stage(page)).toHaveAttribute('data-zoom', String(fit));
});

test('at 200% a dragged box lands where the pointer puts it, and the rulers follow', async ({
  page,
}) => {
  await canvasWithShape(page);
  await zoomTo(page, '200%');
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

test('scrolling, Space and the hand move around a zoomed photo; the magnifier zooms', async ({
  page,
}) => {
  await canvasWithShape(page);
  await zoomTo(page, '200%');
  const before = await shapeBox(page).boundingBox();
  if (!before) throw new Error('no box');
  const middle = { x: before.x + 10, y: before.y + 10 };
  await page.mouse.move(middle.x, middle.y);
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
  await page.mouse.move(now.x + 10, now.y + 10);
  await page.mouse.down();
  await page.mouse.move(now.x - 70, now.y + 10, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);
  await expect
    .poll(async () => Math.round((await shapeBox(page).boundingBox())?.x ?? 0))
    .toBe(Math.round(now.x - 80));
  // The shape itself never moved.
  expect(await placement(page)).toEqual({ x: 0.3, y: 0.3 });

  // H: the hand stays until another tool.
  await page.keyboard.press('h');
  await expect(
    ui(page).canvas.getByRole('button', { name: /^Hand/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('stage-hand')).toBeVisible();

  // Z: a click zooms in a level where it is clicked.
  await page.keyboard.press('z');
  const spot = await shapeBox(page).boundingBox();
  if (!spot) throw new Error('no box');
  await page.mouse.click(spot.x, spot.y);
  await expect(level(page)).toHaveText('300%');
  const after = await shapeBox(page).boundingBox();
  expect(Math.abs((after?.x ?? 0) - spot.x)).toBeLessThan(1.5);
  expect(Math.abs((after?.y ?? 0) - spot.y)).toBeLessThan(1.5);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);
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
  await zoomTo(page, '200%');
  await callTool(page, 'new_canvas', {
    width: 600,
    height: 400,
    background: '#000000',
    name: null,
  });
  await expect(ui(page).photoRows).toHaveCount(2);
  await expect(level(page)).not.toHaveText('200%');
  await callTool(page, 'show', { what: 'photo', photoId: first }, 'auto');
  await expect(level(page)).toHaveText('200%');
});
