import type { Page } from '@playwright/test';

import type { XY } from './area-draw';
import { addLayer, call } from './engine/agent';
import { expect, settle, ui } from './fixtures';
import { openPixels, type Rgb, retouchStage, shownAt } from './retouch';

/*
 * A hand that moves the photo (docs/build/items/S-31.md): the photo it
 * moves, and what the stage shows of it.
 */

export const BANDS: XY = [1200, 800];

/** Level color, darker to the right, with a white line down at 600: where a place went is told by it. */
export const bandsAt = (x: number, y: number): Rgb =>
  Math.abs(x - 600) < 6
    ? [255, 255, 255]
    : [200 - x / 8, 60 + y / 8, ((x >> 4) + (y >> 4)) % 2 ? 90 : 120];

/** Opens it, with a layer over it that changes next to nothing: what the stage shows is drawn from then on, not the file. */
export async function openBands(page: Page) {
  await openPixels(page, BANDS, bandsAt, 'bands.png');
  await addLayer(page, 'layer:adjust', { saturation: 1 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await settle(page);
}

/** The colors of the photo as the stage shows it, the brush's ring and the mouse away from it. */
export async function seenAt(page: Page, places: readonly XY[]) {
  await page.mouse.move(5, 300);
  return shownAt(page, BANDS, places);
}

export type ReshapeTool = 'liquify' | 'pins' | 'planes';

/** Takes a tool that moves the photo: liquify by its key, the others from beside it. */
export async function takeReshape(page: Page, tool: ReshapeTool = 'liquify') {
  const button = ui(page).column.locator(`[data-group-tool="${tool}"]`);
  // The key of the one in hand would put it down.
  if (!(await button.count())) {
    await page.keyboard.press('Shift+ControlOrMeta+X');
  }
  await button.click();
  await expect(retouchStage(page)).toBeVisible();
}

/** What a hand bent, over the stage's picture. */
export const bentOver = (page: Page) => page.locator('canvas[data-bent-over]');

/** The photo itself is drawn as a hand left it, and is what the stage shows. */
export async function bentDrawn(page: Page) {
  await expect(bentOver(page)).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 30_000,
  });
}

/** Chooses what liquify's brush does. */
export const takeWay = (page: Page, way: string) =>
  ui(page).column.locator(`[data-liquify-way="${way}"]`).click();

/** How bright a place is: the white line, or not. */
export const isWhite = ([r, g, b]: readonly number[]) =>
  Math.min(r, g, b) > 200;
