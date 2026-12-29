import type { Page } from '@playwright/test';

import { idle } from './area-work';
import { addLayer, call } from './engine/agent';
import { expect, settle, ui } from './fixtures';
import { SIZE } from './pen';
import { retouched } from './retouch';

/*
 * A shape or a text made a 3D object by hand (docs/build/items/S-58.md),
 * for the desktop's, the tablet's and the phone's tests.
 */

/** A box in pixels of the photo the tests of paths open. */
export const boxAt = (x: number, y: number, width: number, height: number) => ({
  x: x / SIZE[0],
  y: y / SIZE[1],
  width: width / SIZE[0],
  height: height / SIZE[1],
  rotation: 0,
});

export async function pick(page: Page, id: unknown) {
  await call(page, 'select', { photoId: null, id: String(id), same: null });
  await settle(page);
}

/** A rectangle 300 by 400 px in the middle, selected. */
export async function withRect(page: Page, values: object = {}) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#e8c080',
    strokeWidth: 0,
    placement: boxAt(450, 200, 300, 400),
    ...values,
  });
  await pick(page, stepId);
  return String(stepId);
}

export const solidButton = (page: Page) =>
  ui(page).column.locator('[data-bend="three-d"]');
export const kindTile = (page: Page, kind: string) =>
  page.locator(`[data-solid-kind="${kind}"]:visible`);
export const ring = (page: Page) => page.locator('[data-turn-ring]');

/** The values of the shape or path there is. */
export const solidOf = async (page: Page, id?: string) =>
  (await retouched(page)).find((each) =>
    id ? each.id === id : each.kind === 'path',
  )?.values ?? {};

export const turnOf = async (page: Page, id?: string) => {
  const { threeDRotateX, threeDRotateY, threeDRotateZ } = await solidOf(
    page,
    id,
  );
  return [
    Number(threeDRotateX ?? -18),
    Number(threeDRotateY ?? -26),
    Number(threeDRotateZ ?? 8),
  ];
};

export async function drawnNow(page: Page) {
  await settle(page);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await idle(page);
}
