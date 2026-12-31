import type { Page } from '@playwright/test';
import { expect, openWithPicker, photo, settle, test, ui } from '../fixtures';
import { steps } from '../screens/add-sheet';

/*
 * A slider of the values under the hand (docs/build/items/S-92.md): one
 * undo however long it rests on the way, and Escape puts back what was.
 */

const exposure = async (page: Page) =>
  (await steps(page)).find(({ toolId }) => toolId === 'layer:adjust')?.values
    ?.exposure ?? 0;

/** Presses the slider of Exposure at its middle; how wide it is. */
async function hold(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  const { column } = ui(page);
  const slider = column
    .locator('[data-slot="slider"]')
    .filter({ has: page.getByRole('slider', { name: 'Exposure' }) })
    .first();
  await slider.scrollIntoViewIfNeeded();
  const at = await slider.boundingBox();
  if (!at) throw new Error('no slider');
  const to = (share: number) =>
    page.mouse.move(at.x + at.width * share, at.y + at.height / 2, {
      steps: 4,
    });
  await to(0.5);
  await page.mouse.down();
  return to;
}

test('dragged, rested and dragged on, it is one undo', async ({ page }) => {
  const to = await hold(page);
  await to(0.7);
  const first = await exposure(page);
  expect(first).toBeGreaterThan(0);
  // Longer than edits a moment apart are taken together.
  await page.waitForTimeout(1800);
  await to(0.8);
  await page.mouse.up();
  await expect.poll(() => exposure(page)).toBeGreaterThan(first as number);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => exposure(page)).toBe(0);
  await expect(
    ui(page).editor.getByRole('button', { name: 'Undo' }),
  ).toBeDisabled();
});

test('Escape on the way puts back what was, and it stays until let go of', async ({
  page,
}) => {
  const to = await hold(page);
  await to(0.7);
  expect(await exposure(page)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect.poll(() => exposure(page)).toBe(0);
  await to(0.9);
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect(await exposure(page)).toBe(0);
  await expect(
    ui(page).editor.getByRole('button', { name: 'Undo' }),
  ).toBeDisabled();
  // The next drag is another.
  await to(0.5);
  await page.mouse.down();
  await to(0.6);
  await page.mouse.up();
  expect(await exposure(page)).toBeGreaterThan(0);
});
