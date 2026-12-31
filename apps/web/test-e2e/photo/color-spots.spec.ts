import type { Page } from '@playwright/test';

import { addLayer } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { rested, undos } from '../masks/mask';
import { openPixels, retouched, setLine, shownAt } from '../retouch/retouch';
import { onScreen, type XY } from '../selection/area-draw';

/* Colors put on a black-and-white photo by hand (docs/build/items/N-15.md). */

const SIZE: XY = [600, 400];
/** A light half and a dark one. */
const gray = (x: number): [number, number, number] =>
  x < 300 ? [170, 170, 170] : [60, 60, 60];

async function colorized(page: Page) {
  await openPixels(page, SIZE, gray, 'old.png');
  // The person's own colors alone: no model.
  await addLayer(page, 'layer:colorize', { auto: false });
  await rested(page);
  await ui(page).column.locator('[data-take-tool="color-spots"]').click();
  await expect(page.getByLabel('Put colors on the photo').last()).toBeVisible();
}
const spots = async (page: Page) => {
  await rested(page);
  const [{ values }] = await retouched(page);
  return values.points as {
    x: number;
    y: number;
    color: string;
    spread: number;
  }[];
};
const press = async (page: Page, at: XY) =>
  page.mouse.click(...(await onScreen(page, SIZE, at)));

async function pickColor(page: Page, hex: string) {
  await ui(page)
    .column.getByRole('button', { name: /^Color \d/ })
    .click();
  const field = page.getByRole('textbox', { name: /hex/i });
  await field.fill(hex);
  await field.press('Enter');
  await page.keyboard.press('Escape');
}

test('a place pressed and given a color takes it, and what is near and as light; moved, spread wider and taken away', async ({
  page,
}) => {
  await colorized(page);
  const before = await undos(page);
  await press(page, [150, 200]);
  // In the color that is there, till another is picked.
  const [put] = await spots(page);
  expect(put.color).toBe('#aaaaaa');
  expect(put.x).toBeCloseTo(0.25, 2);
  expect(put.y).toBeCloseTo(0.5, 2);
  expect(await undos(page)).toBe(before + 1);
  await pickColor(page, '#d04040');
  const [spot] = await spots(page);
  expect(spot.color).toBe('#d04040');
  const shown = await shownAt(page, SIZE, [
    [165, 215],
    [500, 200],
  ]);
  // Red where it was put, as light as it was; the dark side is as it was.
  expect(shown[0][0] - shown[0][1]).toBeGreaterThan(30);
  expect(Math.max(...shown[1]) - Math.min(...shown[1])).toBeLessThan(6);

  // Dragged elsewhere, one undo.
  const now = await undos(page);
  const [from, to] = await Promise.all([
    onScreen(page, SIZE, [150, 200]),
    onScreen(page, SIZE, [90, 100]),
  ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
  const [moved] = await spots(page);
  expect(moved.x).toBeCloseTo(0.15, 2);
  expect(moved.y).toBeCloseTo(0.25, 2);
  expect(await undos(page)).toBe(now + 1);

  // Its ring, at its right, is how far it reaches.
  const [ring, wider] = await Promise.all([
    onScreen(page, SIZE, [90 + 48, 100]),
    onScreen(page, SIZE, [90 + 120, 100]),
  ]);
  await page.mouse.move(...ring);
  await page.mouse.down();
  await page.mouse.move(...wider, { steps: 6 });
  await page.mouse.up();
  expect((await spots(page))[0].spread).toBeCloseTo(30, 0);
  await setLine(page, 'Spread', 20);
  expect((await spots(page))[0].spread).toBe(20);

  // With the keys: the next one, moved and taken away.
  await press(page, [450, 200]);
  await page.keyboard.press(',');
  await page.keyboard.press('ArrowRight');
  const both = await spots(page);
  expect(both).toHaveLength(2);
  expect(both[0].x).toBeCloseTo(moved.x + 1 / 600, 3);
  await page.keyboard.press('Delete');
  expect(await spots(page)).toHaveLength(1);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await spots(page)).toHaveLength(2);
});
