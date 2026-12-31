import type { StandInFace } from '@photo/engine/testing';
import type { Locator, Page } from '@playwright/test';

import { openImage, start } from '../engine/agent';
import { expect, stubFaceModel, type TestFile } from '../fixtures';
import { openGroup } from '../screens/column';
import { lensOf } from './straighten';

/* What a wide lens stretched, taken back by hand (docs/build/items/N-13.md). */

/** Opens a photo whose faces the stand-in model knows, at the group its perspective is set in. */
export async function openStretched(
  page: Page,
  { file, faces }: { file: TestFile; faces: StandInFace[] },
  { path = '/', group = 'Perspective' } = {},
) {
  await stubFaceModel(page, faces);
  await start(page, path);
  await openImage(page, file);
  return openGroup(page, group);
}

export const projectionOf = async (page: Page) =>
  Number((await lensOf(page))?.values.projection ?? 0);

export async function pressFit(page: Page, name = 'Fit to faces') {
  const button = page.getByRole('button', { name, exact: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-busy', 'false', {
    timeout: 20_000,
  });
}

/** What the faces said, under the button. */
export const fitted = (where: Locator) => where.locator('[data-fitted]');
