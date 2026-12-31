import type { Page } from '@playwright/test';
import { share } from '../design/paint-bucket';
import { penOn, spot, undo } from '../design/pen';
import { boxAt, drawnNow, withRect } from '../design/three-d';
import { colorsAt, start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched, setLine } from './retouch';

/*
 * Pins and liquify's brushes on a shape: the outline itself bends, and is
 * one still (docs/build/items/S-58.md).
 */

const BLUE = '#2040e0';

async function open(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
}
const layerAt = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => ['shape', 'path'].includes(kind));
const blueAt = async (page: Page, places: [number, number][]) =>
  (await colorsAt(page, share(places))).map(([r, , b]) => b > 180 && r < 100);

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const [x, y] = await spot(page, from);
  const [tx, ty] = await spot(page, to);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move((x + tx) / 2, (y + ty) / 2, { steps: 5 });
  await page.mouse.move(tx, ty, { steps: 5 });
  await page.mouse.up();
}
const press = async (page: Page, at: [number, number]) =>
  page.mouse.click(...(await spot(page, at)));

test('a bar bent by three pins', async ({ page }) => {
  await open(page);
  await withRect(page, { fill: BLUE, placement: boxAt(300, 360, 600, 80) });
  await ui(page).column.locator('[data-bend="pins"]').click();
  await expect(page.locator('[data-pins]')).toBeVisible();
  const before = await undos(page);
  await press(page, [330, 400]);
  await press(page, [600, 400]);
  await press(page, [870, 400]);
  await expect(page.locator('[data-pin]')).toHaveCount(3);
  await drag(page, [870, 400], [870, 250]);
  await expect.poll(() => undos(page)).toBe(before + 4);
  await drawnNow(page);
  // Its right end is up, its left where it was.
  expect(
    await blueAt(page, [
      [340, 400],
      [600, 400],
      [860, 255],
      [860, 420],
    ]),
  ).toEqual([true, true, true, false]);
  const layer = await layerAt(page);
  expect(layer?.kind).toBe('shape');
  expect(layer?.values.warp).toBe('puppet');

  // Its color is still a shape's, and its pins are there when they are taken again.
  await page.keyboard.press('Escape');
  await ui(page).column.locator('[data-bend="pins"]').click();
  await expect(page.locator('[data-pin]')).toHaveCount(3);
  await page.locator('[data-pin="2"]').focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-pin]')).toHaveCount(2);
  await drawnNow(page);
  expect(await blueAt(page, [[860, 420]])).toEqual([true]);
  await undo(page);
  await expect(page.locator('[data-pin]')).toHaveCount(3);
});

/** The brush, on a 300 px square: from its middle to the right, past its side. */
async function brushed(page: Page, way: string) {
  await ui(page).column.locator(`[data-shape-way="${way}"]`).click();
  await setLine(page, 'Size', 160);
  await setLine(page, 'Strength', 90);
  await drag(page, [740, 400], way === 'warp' ? [840, 400] : [745, 405]);
  await drawnNow(page);
}

test('liquify’s brushes on a square: one stroke is one undo, and it is a path still', async ({
  page,
}) => {
  await open(page);
  await withRect(page, { fill: BLUE, placement: boxAt(450, 250, 300, 300) });
  await page.keyboard.press('Shift+ControlOrMeta+X');
  await expect(
    ui(page).column.locator('[data-shape-way="warp"]'),
  ).toBeVisible();
  const before = await undos(page);
  await brushed(page, 'warp');
  expect(await undos(page)).toBe(before + 1);
  expect(
    await blueAt(page, [
      [790, 400],
      [790, 270],
      [600, 400],
    ]),
  ).toEqual([true, false, true]);
  const layer = await layerAt(page);
  expect(layer?.kind).toBe('path');
  expect(layer?.values.fill).toBe(BLUE);
  await undo(page);
  await expect.poll(async () => (await layerAt(page))?.kind).toBe('shape');
  await drawnNow(page);
  const square = await layerAt(page);
  for (const way of [
    'twirl',
    'pucker',
    'bloat',
    'scallop',
    'crystallize',
    'wrinkle',
  ]) {
    await brushed(page, way);
    await expect
      .poll(async () => (await layerAt(page))?.kind, { message: way })
      .toBe('path');
    await undo(page);
    await expect
      .poll(async () => (await layerAt(page))?.id, { message: way })
      .toBe(square?.id);
  }
});

test('with nothing of a shape selected, the brush is the photo’s', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('Shift+ControlOrMeta+X');
  await expect(
    ui(page).column.locator('[data-liquify-way]').first(),
  ).toBeVisible();
  await expect(ui(page).column.locator('[data-shape-way]')).toHaveCount(0);
});
