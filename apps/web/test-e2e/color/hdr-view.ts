import type { Page } from '@playwright/test';

import { expect, ui } from '../fixtures';

/** HDR by the zoom, where the screen can show light past white. */
export const toggleOf = (page: Page) =>
  ui(page).editor.getByRole('button', { name: 'HDR' });

/** The open photo's picture on the stage; the one under it as they change isn't an image to anyone. */
export const picture = (page: Page) =>
  ui(page).editor.locator('canvas[role="img"]');

/** The same when it is the canvas that holds light past white. */
export const litPicture = (page: Page) =>
  ui(page).editor.locator('canvas[role="img"][data-hdr]');

/** The stage picture's levels at these shares of its width, half way down. */
export const levelsAt = (page: Page, shares: number[]) =>
  picture(page).evaluate((canvas: HTMLCanvasElement, shares) => {
    const copy = new OffscreenCanvas(canvas.width, canvas.height);
    const context = copy.getContext('2d');
    context?.drawImage(canvas, 0, 0);
    return shares.map(
      (x) =>
        context?.getImageData(
          Math.floor(canvas.width * x),
          canvas.height >> 1,
          1,
          1,
        ).data[0] ?? -1,
    );
  }, shares);

/** White, half way across the HDR photo, is 237 in its SDR picture, one level of dither aside. */
export const expectSdrWhite = (page: Page) =>
  expect
    .poll(async () => Math.abs((await levelsAt(page, [0.5]))[0] - 237))
    .toBeLessThanOrEqual(1);
