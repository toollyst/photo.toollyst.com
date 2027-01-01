import type { Page } from '@playwright/test';

import { addLayer, call, decode, newCanvas, start } from '../engine/agent';
import { expect, settle, ui } from '../fixtures';

/*
 * A design with an ink of its own, seen as it prints (docs/build/items/
 * N-21.md), for its tests in any window.
 */

export const RED = '#c8102f';

/** A 400 × 300 design on white: blue over its top half; a rect on that and one under it, both of the swatch `name` and no ink yet. */
export async function twoRects(page: Page, name: string, path = '/') {
  await start(page, path);
  await newCanvas(page, 400, 300);
  const rect = async (
    [x, y, width, height]: [number, number, number, number],
    fill: string,
  ) => {
    const { stepId } = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill,
      placement: { x, y, width, height, rotation: 0 },
    });
    return String(stepId);
  };
  await rect([0, 0, 1, 0.5], '#2040c0');
  const over = await rect([0.1, 0.1, 0.3, 0.3], RED);
  const under = await rect([0.1, 0.6, 0.3, 0.3], RED);
  const swatches = (args: Record<string, unknown>) =>
    call(page, 'swatches', {
      photoId: null,
      kind: 'swatch',
      id: null,
      name: null,
      swatch: null,
      style: null,
      to: null,
      ...args,
    });
  const { id } = await swatches({
    action: 'set',
    name,
    swatch: { color: RED, global: true },
  });
  await swatches({ action: 'apply', id, to: { layers: [over, under] } });
  await settle(page);
  return { over, under, swatch: String(id) };
}

/** What the stage shows in the rects, on the blue beside them, and on paper. */
export async function seen(page: Page) {
  await page.waitForTimeout(100);
  const photo = await page.locator('[data-photo-shown]').boundingBox();
  if (!photo) throw new Error('no photo');
  const shot = await page.screenshot({ clip: photo });
  const { pixels } = await decode(
    page,
    { base64: shot.toString('base64'), mimeType: 'image/png' },
    [
      [0.25, 0.25],
      [0.25, 0.75],
      [0.6, 0.25],
      [0.6, 0.6],
    ],
  );
  const [over, under, blue, paper] = pixels;
  return { over, under, blue, paper };
}

export const bar = (page: Page) => page.locator('[data-print-bar]');
export const column = (page: Page) => ui(page).column;

/** Makes a swatch an ink of its own by its switch, where the swatches are listed. */
export async function spotOn(page: Page, name: string, label = 'Spot color') {
  await column(page).getByRole('button', { name, exact: true }).click();
  const made = column(page).locator('[data-swatch]');
  await made.getByRole('switch', { name: label }).click();
  await expect(made.getByRole('switch', { name: label })).toBeChecked();
  return made;
}
