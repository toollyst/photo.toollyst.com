import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import { expect, settle, ui } from '../fixtures';

/*
 * The column (docs/build/items/S-01.md) for its tests in any window: on the
 * right, under the photo of an upright tablet, or in the sheet a phone has
 * for it.
 */

/** The button of a phone's row that opens the sheet, by what is selected. */
export const valuesButton = (page: Page) =>
  ui(page).editor.getByRole('button', {
    name: /^(Adjust|Values|Features|보정|값|기능)$/,
  });

/** The values of what is selected, in view: on a phone, from its row. */
export async function openValues(page: Page) {
  const { column } = ui(page);
  if (!(await column.isVisible())) await valuesButton(page).click();
  await expect(column).toBeVisible();
  await settle(page);
  return column;
}

/** A phone's sheet away again; a column stays. */
export async function closeValues(page: Page) {
  const { column } = ui(page);
  if ((page.viewportSize()?.width ?? 0) >= 640) return;
  if (!(await column.isVisible())) return;
  await column.getByRole('button', { name: /^(Done|완료)$/ }).click();
  await expect(column).toHaveCount(0);
}

/** A group of the photo's own values (Light, Effects …), opened if it is folded. */
export async function openGroup(page: Page, name: string) {
  const group = (await openValues(page)).getByRole('region', {
    name,
    exact: true,
  });
  const button = group.locator('h3 button');
  if ((await button.getAttribute('aria-expanded')) !== 'true') {
    // On its name: a button of the group's own can stand on the line.
    await button.click({ position: { x: 8, y: 12 } });
    await settle(page);
  }
  return group;
}

/** One of the photo's own tools, from its tile. */
export async function takePhotoTool(page: Page, name: string) {
  await closeValues(page);
  await ui(page)
    .editor.getByRole('toolbar', { name: /^(Photo tools|사진 도구)$/ })
    .getByRole('button', { name, exact: true })
    .click();
  await settle(page);
}

/** Puts a layer on as an agent does, and selects it. */
export async function put(
  page: Page,
  toolId: string,
  values: Record<string, unknown> | null = null,
  layerId: string | null = null,
) {
  const added = (await call(page, 'add_layer', {
    photoId: null,
    toolId,
    values,
    layerId,
  })) as { stepId: string; layerId?: string };
  await pickStep(page, added.stepId);
  return added;
}

export const pickStep = (page: Page, id: string) =>
  call(page, 'select', { photoId: null, id, same: null });

export const boxAt = (x: number, y: number, side = 0.2) => ({
  placement: { x, y, width: side, height: side, rotation: 0 },
});

/** A place on the photo as shown, 0–1 across and down, on the screen. */
export async function onPhoto(page: Page, x: number, y: number) {
  const photo = await ui(page).stage.boundingBox();
  if (!photo) throw new Error('no photo');
  return { x: photo.x + photo.width * x, y: photo.y + photo.height * y };
}

/** Drags from one place on the photo to another. */
export async function dragOn(
  page: Page,
  from: [number, number],
  to: [number, number],
) {
  const start = await onPhoto(page, ...from);
  const end = await onPhoto(page, ...to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await page.mouse.up();
}
