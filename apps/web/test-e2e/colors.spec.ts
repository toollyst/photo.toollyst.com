import type { Page } from '@playwright/test';

import { addLayer, call, colorsAt, start } from './engine/agent';
import { expect, settle, stubPaper, test, ui } from './fixtures';
import { undos } from './mask';
import { penOn, spot, undo } from './pen';
import { retouched } from './retouch';

/*
 * One color picker wherever a color is (docs/build/items/S-54.md): a field
 * and a strip, numbers, the photo's own, one off the photo, and swatches
 * which what they are put on follows.
 */

const column = (page: Page) => ui(page).column;
const picker = (page: Page) => page.locator('[data-color-picker]');
const outline = (page: Page) =>
  column(page).locator('[data-outline] [data-color]');

async function withBox(page: Page, values: Record<string, unknown> = {}) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00aa00',
    stroke: '#cc3300',
    strokeWidth: 5,
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    ...values,
  });
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}

const valuesOf = async (page: Page, id: string) =>
  (await retouched(page)).find((each) => each.id === id)?.values as Record<
    string,
    unknown
  >;

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
});

test('a color is dragged, typed and undone as one', async ({ page }) => {
  const id = await withBox(page);
  await outline(page).click();
  const before = await undos(page);
  const field = picker(page).getByRole('slider', {
    name: 'Saturation and brightness',
  });
  const box = await field.boundingBox();
  if (!box) throw new Error('no field');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Past its corner: all of the hue there is.
  await page.mouse.move(box.x + box.width + 40, box.y - 40, { steps: 6 });
  await page.mouse.up();
  const stroke = async () => (await valuesOf(page, id)).stroke;
  await expect.poll(stroke).toBe('#ff4000');
  expect(await undos(page)).toBe(before + 1);
  // Black has no hue, and the strip keeps the one there was.
  const hue = picker(page).getByRole('slider', { name: 'Hue' });
  await field.press('Shift+ArrowDown');
  for (let i = 0; i < 9; i++) await field.press('Shift+ArrowDown');
  await expect.poll(stroke).toBe('#000000');
  await expect(hue).toHaveAttribute('aria-valuetext', '15°');
  await picker(page)
    .getByRole('combobox', { name: 'How the color is written' })
    .selectOption('RGB');
  const blue = picker(page).getByRole('spinbutton', { name: 'Blue' });
  await blue.fill('255');
  await blue.press('Enter');
  await expect.poll(stroke).toBe('#0000ff');
  await page.keyboard.press('Escape');
  await expect(picker(page)).toHaveCount(0);
  // Picked lately, it is there to pick again.
  await outline(page).click();
  await expect(
    picker(page)
      .getByRole('region', { name: 'Picked lately' })
      .getByRole('button', { name: 'Color #0000ff' }),
  ).toBeVisible();
});

test('a color off the photo is the one that shows there, and Escape calls it off', async ({
  page,
}) => {
  const id = await withBox(page);
  await outline(page).click();
  const drop = picker(page).getByRole('button', {
    name: 'Pick from the photo',
  });
  await drop.click();
  const dropper = page.getByRole('button', {
    name: 'Pick a color from the photo',
  });
  await expect(dropper).toBeVisible();
  await expect(picker(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dropper).toHaveCount(0);
  await outline(page).click();
  await drop.click();
  await expect(dropper).toHaveAttribute('aria-busy', 'false');
  // The green of the shape itself, not the photo under it.
  await page.mouse.click(...(await spot(page, [600, 400])));
  await expect
    .poll(async () => (await valuesOf(page, id)).stroke)
    .toBe('#00aa00');
  await expect(dropper).toHaveCount(0);
});

test('a kept color is put on a gradient’s color, and all that follow it change as one', async ({
  page,
}) => {
  const id = await withBox(page, {
    fillStyle: 'gradient',
    fillEnd: '#ffffff',
    fillStops: [{ at: 50, color: '#888888' }],
  });
  const { id: brand } = (await call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'set',
    id: null,
    name: 'Brand',
    swatch: { color: '#2244ff', global: true },
  })) as { id: string };
  await outline(page).click();
  await picker(page).getByRole('button', { name: 'Brand' }).click();
  await expect(outline(page)).toHaveAccessibleName('Outline color: Brand');
  await page.keyboard.press('Escape');
  await column(page).getByRole('button', { name: 'Color 2 at 50%' }).click();
  const stop = column(page).locator('[data-gradient] [data-color]');
  await stop.click();
  await picker(page).getByRole('button', { name: 'Brand' }).click();
  await expect(stop).toHaveAccessibleName('Color 2: Brand');
  await page.keyboard.press('Escape');
  await settle(page);

  const before = await undos(page);
  await call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'set',
    id: brand,
    swatch: { color: '#ff0000' },
  });
  await settle(page);
  expect(await undos(page)).toBe(before + 1);
  const now = await valuesOf(page, id);
  expect(now.stroke).toBe('#ff0000');
  expect(now.fillStops).toEqual([{ at: 50, color: '#ff0000', swatch: brand }]);
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([255, 0, 0]);
  await undo(page);
  await expect
    .poll(async () => (await valuesOf(page, id)).stroke)
    .toBe('#2244ff');

  // Changed by hand, it follows no more.
  await outline(page).click();
  const hex = picker(page).getByRole('textbox', { name: 'HEX' });
  await hex.fill('#123456');
  await expect(outline(page)).toHaveAccessibleName('Outline color: #123456');
  // And is kept by a press.
  await picker(page).getByRole('button', { name: 'Keep this color' }).click();
  await expect(
    picker(page)
      .getByRole('region', { name: 'Swatches' })
      .getByRole('button', { name: '#123456' }),
  ).toBeVisible();
});
