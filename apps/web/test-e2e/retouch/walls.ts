import type { Locator, Page } from '@playwright/test';
import { spot } from '../design/pen';
import { expect } from '../fixtures';

/*
 * The perspective grid by hand (docs/build/items/S-58.md), for the
 * desktop's, the tablet's and the phone's tests.
 */

export const wallCorner = (page: Page, name: string) =>
  page.locator(`[data-wall-corner="${name}"]`);
export const layOnButton = (page: Page, plane: string) =>
  page.locator(`[data-lay-on="${plane}"]:visible`);

/** Takes the grid in hand by its key. */
export async function takeWalls(page: Page) {
  await page.keyboard.press('Shift+V');
  await expect(page.locator('[data-walls]')).toBeVisible();
}

/** Where a handle is, in pixels of the photo. */
export async function placeOf(page: Page, handle: Locator) {
  const box = await handle.boundingBox();
  const [left, top] = await spot(page, [0, 0]);
  const [right] = await spot(page, [1200, 0]);
  if (!box) throw new Error('no handle');
  const by = 1200 / (right - left);
  return [
    (box.x + box.width / 2 - left) * by,
    (box.y + box.height / 2 - top) * by,
  ] as const;
}

/** The corners of the layer on its wall, clockwise from the top left. */
export async function laidAt(page: Page) {
  await expect(page.locator('[data-wall-size]')).toHaveCount(4);
  const at: (readonly [number, number])[] = [];
  for (const i of [0, 1, 2, 3]) {
    at.push(await placeOf(page, page.locator(`[data-wall-size="${i}"]`)));
  }
  return at;
}

/** How tall a layer is at its left and at its right, on its wall. */
export async function sidesOf(page: Page) {
  const [tl, tr, br, bl] = await laidAt(page);
  return { left: bl[1] - tl[1], right: br[1] - tr[1] };
}
