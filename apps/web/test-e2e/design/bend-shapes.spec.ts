import type { Page } from '@playwright/test';

import { addLayer, colorsAt, start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched, setLine } from '../retouch/retouch';
import { share } from './paint-bucket';
import { penOn, spot, undo } from './pen';
import { boxAt, drawnNow, pick, withRect } from './three-d';

/*
 * A shape, a path and a text bent by hand as a picture is, shapes and
 * words still (docs/build/items/S-58.md).
 */

const BLUE = '#2040e0';

async function open(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
}
const bend = (page: Page, tool: string) =>
  ui(page).column.locator(`[data-bend="${tool}"]`);
const valuesOf = async (page: Page, kind: string) =>
  (await retouched(page)).find((each) => each.kind === kind)?.values ?? {};
/** Whether the places (px of the photo) are blue. */
const blueAt = async (page: Page, places: [number, number][]) =>
  (await colorsAt(page, share(places))).map(([r, , b]) => b > 180 && r < 100);

test('a shape bent by a ready-made warp, then by a point, is the shape still', async ({
  page,
}) => {
  await open(page);
  await withRect(page, {
    fill: BLUE,
    placement: boxAt(400, 300, 400, 200),
  });
  await bend(page, 'warp').click();
  await expect(page.locator('[data-warp-mesh="4x4"]')).toBeVisible();
  const before = await undos(page);
  await ui(page).column.locator('[data-warp-style="arc"]').click();
  await expect
    .poll(async () => (await valuesOf(page, 'shape')).warp)
    .toBe('arc');
  expect(await undos(page)).toBe(before + 1);
  await setLine(page, 'Bend', 40);
  expect((await valuesOf(page, 'shape')).warpBend).toBe(40);
  await drawnNow(page);
  // Its top's ends are down, its middle where it was; under its foot is bare.
  expect(
    await blueAt(page, [
      [405, 305],
      [600, 310],
      [600, 540],
    ]),
  ).toEqual([false, true, false]);

  // By hand from there: the mesh is where the warp was, and a point is pulled.
  await ui(page).column.locator('[data-warp-grid="3"]').click();
  await expect(page.locator('[data-warp-mesh="3x3"]')).toBeVisible();
  const point = page.locator('[data-warp-point="7"]');
  const at = await point.boundingBox();
  if (!at) throw new Error('no point');
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await valuesOf(page, 'shape')).warp)
    .toBe('mesh');
  await drawnNow(page);
  expect(await blueAt(page, [[600, 540]])).toEqual([true]);
  const now = await valuesOf(page, 'shape');
  expect(now.shape).toBe('rect');

  await ui(page).column.locator('[data-warp-remove]').click();
  await expect
    .poll(async () => (await valuesOf(page, 'shape')).warp ?? 'none')
    .toBe('none');
  await undo(page);
  await expect
    .poll(async () => (await valuesOf(page, 'shape')).warp)
    .toBe('mesh');
});

test('a sign laid on a wall by its corners', async ({ page }) => {
  await open(page);
  await withRect(page, {
    fill: BLUE,
    placement: boxAt(400, 300, 400, 200),
  });
  await bend(page, 'corners').click();
  const corner = page.locator('[data-picture-corner="1"]');
  const [x, y] = await spot(page, [800, 300]);
  await expect(corner).toBeVisible();
  await page.mouse.move(x, y);
  await page.mouse.down();
  const [tx, ty] = await spot(page, [800, 200]);
  await page.mouse.move(tx, ty, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await valuesOf(page, 'shape')).warp)
    .toBe('perspective');
  await drawnNow(page);
  expect(
    await blueAt(page, [
      [780, 215],
      [420, 260],
    ]),
  ).toEqual([true, false]);
  await page.keyboard.press('Shift+ArrowUp');
  const { warpMesh } = await valuesOf(page, 'shape');
  // Ten pixels of the screen further up, in the shape's own box.
  const [, , , top] = (warpMesh as { points: number[] }).points;
  expect(top).toBeLessThan(-0.55);
});

for (const position of ['free', 'bottom'] as const) {
  test(`a text at ${position} bent as a flag, its words changed after`, async ({
    page,
  }) => {
    await open(page);
    const { stepId } = await addLayer(page, 'layer:text', {
      text: 'WAVE',
      color: BLUE,
      ...(position === 'free'
        ? { position, placement: boxAt(300, 300, 600, 160) }
        : { position, size: 20 }),
    });
    await pick(page, stepId);
    await bend(page, 'warp').click();
    const mesh = page.locator('[data-warp-mesh]');
    await expect(mesh).toBeVisible();
    // Over the words: the mesh is on the box the warp bends.
    const over = await mesh.boundingBox();
    const [left, top] = await spot(page, [0, 0]);
    const [right, bottom] = await spot(page, [1200, 800]);
    if (!over) throw new Error('no mesh');
    expect(over.x).toBeGreaterThan(left);
    expect(over.x + over.width).toBeLessThan(right);
    expect(over.y).toBeGreaterThan(top);
    expect(over.y + over.height).toBeLessThan(bottom);
    await ui(page).column.locator('[data-warp-style="flag"]').click();
    await expect
      .poll(async () => (await valuesOf(page, 'text')).warp)
      .toBe('flag');
    await drawnNow(page);
    const words = page.getByRole('textbox', { name: 'Text' }).first();
    await page.keyboard.press('Escape');
    await words.fill('STILL WORDS');
    await expect
      .poll(async () => (await valuesOf(page, 'text')).text)
      .toBe('STILL WORDS');
    expect((await valuesOf(page, 'text')).warp).toBe('flag');
  });
}
