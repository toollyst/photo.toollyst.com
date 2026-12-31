import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import { expect, ui } from '../fixtures';

/*
 * A hand on the area tools (docs/build/items/S-20.md), for their desktop,
 * tablet and phone tests: a canvas to draw on, places of its pixels on the
 * screen, and the presses.
 */

export const blank = (
  page: Page,
  width: number,
  height: number,
  background = '#8899aa',
) =>
  call(page, 'new_canvas', {
    width,
    height,
    background,
    name: 'area',
    pages: null,
    gap: null,
  });

/** What an area tool draws on; there once one is in hand. */
export const areaStage = (page: Page) => page.locator('[data-area-stage]');

export type XY = [x: number, y: number];

/** The photo's own box on the screen, not rounded. */
export const photoBox = (page: Page) =>
  ui(page).stage.evaluate((stage) => {
    const { left, top, width, height } = stage.getBoundingClientRect();
    return { left, top, width, height };
  });

/** Where a place of a photo `size` pixels big is on the screen, in whole px; the middle of the pixel. */
export async function onScreen(
  page: Page,
  [width, height]: XY,
  [x, y]: XY,
): Promise<XY> {
  const box = await photoBox(page);
  return [
    box.left + ((x + 0.5) * box.width) / width,
    box.top + ((y + 0.5) * box.height) / height,
  ];
}

/** The pixel of the photo under a point of the screen. */
export async function pixelUnder(
  page: Page,
  [width, height]: XY,
  [x, y]: XY,
): Promise<XY> {
  const box = await photoBox(page);
  return [
    Math.floor(((x - box.left) * width) / box.width),
    Math.floor(((y - box.top) * height) / box.height),
  ];
}

/** Presses at the first of the points on the screen, goes by the others, and lets go. */
export async function pull(
  page: Page,
  points: readonly XY[],
  { hold = false, steps = 4 }: { hold?: boolean; steps?: number } = {},
) {
  const [first, ...rest] = points;
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(...point, { steps });
  if (!hold) await page.mouse.up();
}

/** The points an outline has so far, as the stage draws them. */
export const outlineShown = (page: Page) =>
  page.locator('[data-first-point]').count();

/** What the history says is undone next, by the dock's button. */
export const undoOn = (page: Page) =>
  ui(page).dock.getByRole('button', { name: /^(Undo|실행 취소)/ });

export const title = (page: Page) =>
  ui(page).column.getByRole('heading', { level: 2 });

/** Takes a tool by its key, and waits for its stage. */
export async function take(page: Page, key: string) {
  await page.keyboard.press(key);
  await expect(areaStage(page)).toBeVisible();
}
