import type { Page } from '@playwright/test';
import { expect, ui } from '../fixtures';
import { retouchStage } from '../retouch/retouch';
import { onScreen, type XY } from '../selection/area-draw';

/* A hand with the Brush (docs/build/items/S-74.md), for its tests. */

export async function takeBrush(page: Page) {
  await page.keyboard.press('b');
  await expect(retouchStage(page)).toBeVisible();
}

/** Something of the brush in its options, pressed. */
export const chip = (page: Page, name: string) =>
  ui(page).column.getByRole('button', { name, exact: true });

/** Whether a brush worker's paint is under the hand now, and as what. */
export const liveLook = (page: Page) =>
  page
    .locator('canvas[data-stroke-live]')
    .getAttribute('data-stroke-live', { timeout: 5000 });

/** The stage as the screen shows it in a box of the photo's pixels, kept in the page by a name. */
export async function keepShown(
  page: Page,
  name: string,
  size: XY,
  [left, top, right, bottom]: readonly [number, number, number, number],
) {
  const [x, y] = await onScreen(page, size, [left, top]);
  const [x1, y1] = await onScreen(page, size, [right, bottom]);
  const shot = await page.screenshot({
    clip: {
      x: Math.ceil(x),
      y: Math.ceil(y),
      width: Math.floor(x1) - Math.ceil(x),
      height: Math.floor(y1) - Math.ceil(y),
    },
  });
  await page.evaluate(
    async ({ data, name }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const host = window as unknown as { __shown?: Record<string, ImageData> };
      host.__shown = {
        ...host.__shown,
        [name]: context.getImageData(0, 0, bitmap.width, bitmap.height),
      };
    },
    { data: shot.toString('base64'), name },
  );
}

/** How two of those differ: on the average and at most, of 255, and in how many pixels by more than a few. */
export const shownApart = (page: Page, a: string, b: string) =>
  page.evaluate(
    ({ a, b }) => {
      const host = window as unknown as { __shown: Record<string, ImageData> };
      const [one, two] = [host.__shown[a], host.__shown[b]];
      let [sum, most, many] = [0, 0, 0];
      for (let i = 0; i < one.data.length; i += 4) {
        let off = 0;
        for (let c = 0; c < 3; c++) {
          off = Math.max(off, Math.abs(one.data[i + c] - two.data[i + c]));
        }
        sum += off;
        most = Math.max(most, off);
        if (off > 12) many++;
      }
      const count = one.data.length / 4;
      return { mean: sum / count, most, many: many / count };
    },
    { a, b },
  );
