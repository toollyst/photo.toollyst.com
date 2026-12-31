import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import {
  expect,
  openWithPicker,
  pixelPng,
  settle,
  test,
  ui,
} from '../fixtures';

/*
 * What only an agent could select before (docs/build/items/S-92.md): a band
 * along the selection's edge, the colors like it, joined to it or anywhere,
 * and what is in focus.
 */

/** Gray, with two red squares apart from each other, the left one in fine stripes. */
const squares = pixelPng(600, 400, (x, y) => {
  const inside = (from: number) =>
    x >= from && x < from + 120 && y >= 140 && y < 260;
  if (inside(80)) return [200 + (x % 2) * 6, 40, 40];
  if (inside(400)) return [200, 40, 40];
  return [128, 128, 128];
});

/** Finds a command by its name and does it. */
async function ask(page: Page, typed: string) {
  await page.keyboard.press('ControlOrMeta+k');
  const finder = page.getByRole('dialog', { name: 'Find a command' });
  await finder.getByRole('combobox').fill(typed);
  await page.keyboard.press('Enter');
  await expect(finder).toHaveCount(0);
}

/** How many of the photo's pixels are selected, and the box round them. */
async function selected(page: Page) {
  const { selection } = await call(
    page,
    'measure',
    { photoId: null, line: null, selection: true },
    'ask',
  );
  const { area, bounds } = selection as {
    area: number;
    bounds: { x: number; y: number; width: number; height: number };
  };
  return { area, bounds };
}

async function start(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [
    { name: 'squares.png', mimeType: 'image/png', buffer: squares },
  ]);
  await settle(page);
}

test('a band along the edge, and the colors like it, joined to it or anywhere', async ({
  page,
}) => {
  await start(page);
  await call(page, 'select_area', {
    photoId: null,
    how: 'replace',
    kind: 'rect',
    xy: [100 / 600, 160 / 400, 60 / 600, 80 / 400],
  });
  const drawn = { x: 100, y: 160, width: 60, height: 80 };
  expect((await selected(page)).bounds).toEqual(drawn);
  await ask(page, 'border');
  const part = page.locator('[data-modify-selection]');
  const way = (name: string) => part.locator(`[data-way="${name}"]`);

  // All of the square it is in, and not the other.
  await way('grow').click();
  await expect(way('grow')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await selected(page)).bounds)
    .toEqual({ x: 80, y: 140, width: 120, height: 120 });
  // Another way is of what was selected, not of what the last made.
  await way('similar').click();
  await expect
    .poll(async () => (await selected(page)).bounds)
    .toEqual({ x: 80, y: 140, width: 440, height: 120 });
  expect((await selected(page)).area).toBeCloseTo(2 * 120 * 120, -2);
  await way('border').click();
  const width = part.getByRole('spinbutton', { name: 'Width' });
  await width.fill('10');
  await width.press('Enter');
  // Ten pixels wide on the edge drawn: a ring, its middle left out.
  await expect
    .poll(async () => (await selected(page)).bounds.width)
    .toBeGreaterThan(66);
  const ring = await selected(page);
  expect(ring.bounds.width).toBeLessThan(74);
  expect(ring.area).toBeGreaterThan(2000);
  expect(ring.area).toBeLessThan(3400);
  // However many ways were looked at, one undo is what was drawn.
  await ui(page).editor.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await selected(page)).bounds).toEqual(drawn);
  await expect(way('border')).toHaveAttribute('aria-pressed', 'false');
});

test('what is in focus, more or less of it', async ({ page }) => {
  await start(page);
  await page.keyboard.press('m');
  const { column } = ui(page);
  await expect(column.locator('[data-focus-reach]')).toHaveCount(0);
  await column.locator('[data-find="focus"]').click();
  // The stripes and the edges of the squares are sharp, the gray is not.
  await expect(column.locator('[data-focus-reach]')).toBeVisible();
  const { area } = await selected(page);
  expect(area).toBeGreaterThan(500);
  expect(area).toBeLessThan(600 * 400 * 0.6);
  const reach = column.getByRole('spinbutton', {
    name: 'How much is in focus',
  });
  await reach.fill('10');
  await reach.press('Enter');
  await expect.poll(async () => (await selected(page)).area).toBeLessThan(area);
});
