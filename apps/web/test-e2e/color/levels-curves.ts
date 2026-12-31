import type { Page } from '@playwright/test';
import { valuesOf } from '../engine/develop';
import { expect, settle, ui } from '../fixtures';
import { openGroup } from '../screens/column';

/*
 * Levels, the curve and picking on the photo (docs/build/items/S-11.md) for
 * their tests in any window: over the photo's values or a layer's.
 */

export const levelsOf = (page: Page) =>
  ui(page).column.locator('[data-levels]');
export const curveOf = (page: Page) => ui(page).column.locator('[data-curve]');
export const thresholdOf = (page: Page) =>
  ui(page).column.locator('[data-threshold]');

export const handleOf = (page: Page, key: string) =>
  ui(page).column.locator(`[data-handle="${key}"]`);
/** The number of a handle, by its name: beside its slider in the same part. */
export const numberIn = (page: Page, name: string) =>
  ui(page)
    .column.locator('[data-levels], [data-curve], [data-threshold]')
    .getByRole('spinbutton', { name, exact: true });

/** A handle's middle, on the screen, and the track it is on. */
export async function placeOfHandle(page: Page, key: string) {
  const handle = handleOf(page, key);
  await handle.scrollIntoViewIfNeeded();
  await settle(page);
  const [at, track] = await handle.evaluate((element) => {
    const middle = (part: Element | null) => part?.getBoundingClientRect();
    return [middle(element), middle(element.parentElement)];
  });
  if (!at || !track) throw new Error('not laid out');
  return {
    x: at.x + at.width / 2,
    y: at.y + at.height / 2,
    left: track.x,
    width: track.width,
  };
}

/** Drags a handle by levels of 255 (its whole track). */
export async function dragHandle(
  page: Page,
  key: string,
  by: number,
  { up = true, steps = 5 } = {},
) {
  const { x, y, width } = await placeOfHandle(page, key);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (width * by) / 255, y, { steps });
  if (up) await page.mouse.up();
}

/** The channels of the curve and its ranges, as their buttons are named. */
export async function showCurve(page: Page, name: string) {
  const button = curveOf(page)
    .getByRole('group')
    .getByRole('button', { name, exact: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await settle(page);
}

export const graphOf = (page: Page) =>
  curveOf(page).locator('fieldset').first();
export const pointsOf = (page: Page) =>
  curveOf(page).locator('[data-curve-point]');

/** A channel's points on the photo's own curve, or the curve layer's, in levels: [in, out] each. */
export async function pointsIn(page: Page, channel = 'rgb') {
  const values = (await valuesOf(page, 'layer:curve')) as
    | { curve?: Record<string, number[]> }
    | undefined;
  const points = values?.curve?.[channel] ?? [0, 0, 1, 1];
  return Array.from({ length: points.length / 2 }, (_, i) => [
    Math.round(points[i * 2] * 255),
    Math.round(points[i * 2 + 1] * 255),
  ]);
}

export const picker = (page: Page) => page.locator('[data-curve-pick]');

/** Takes the picking tool from its button beside the curve. */
export async function takePicker(page: Page) {
  if (!(await curveOf(page).isVisible())) await openGroup(page, 'Curves');
  await curveOf(page)
    .getByRole('button', { name: 'Pick a tone on the photo' })
    .click();
  await expect(picker(page)).toBeVisible();
}
