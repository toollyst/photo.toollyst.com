import type { Page } from '@playwright/test';

import { serveAvif } from '../engine/avif';
import { hdrPhoto } from '../engine/files/hdr-photo';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  ui,
  wrappedLabels,
} from '../fixtures';

/** The Export sheet, open on an HDR photo just opened by hand. */
export async function openHdrExport(page: Page, path = '/') {
  await serveAvif(page);
  await page.goto(path);
  await openWithPicker(page, [await hdrPhoto(page)]);
  await expect(ui(page).stage).toBeVisible();
  return openExport(page);
}

export async function openExport(page: Page) {
  await ui(page)
    .topBar.getByRole('button', { name: /^(Export|내보내기)$/ })
    .click();
  const panel = page.getByRole('dialog', { name: /^(Export|내보내기)$/ });
  await expect(panel).toBeVisible();
  return panel;
}

/** The HDR switch fits its sheet in every theme and language, and only what holds light offers it. */
export async function expectHdrSwitchFits(page: Page, path: string) {
  const panel = await openHdrExport(page, path);
  const hdr = panel.getByRole('switch', { name: 'HDR' });
  await expect(hdr).toBeChecked();
  const save = panel.getByRole('button', { name: /^(Save…|저장…)$/ });
  // Where it is once the sheet is there.
  await panel.evaluate((sheet) =>
    Promise.all(
      [sheet, sheet.parentElement ?? sheet].flatMap((each) =>
        each.getAnimations({ subtree: true }).map(({ finished }) => finished),
      ),
    ),
  );
  const at = await save.boundingBox();
  await expectNoCutText(page, 'Export with HDR');
  await expectNoHorizontalOverflow(page);
  expect(await wrappedLabels(page)).toEqual([]);
  await panel.getByRole('radio', { name: /^AVIF/ }).click();
  await expect(hdr).toBeVisible();
  await panel.getByRole('radio', { name: /^PNG/ }).click();
  await expect(hdr).toBeHidden();
  // Nothing moves for it.
  expect(await save.boundingBox()).toEqual(at);
}
