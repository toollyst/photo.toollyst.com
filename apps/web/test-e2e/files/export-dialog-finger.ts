import { expect, type Page } from '@playwright/test';

import { expectNoCutText, expectNoHorizontalOverflow, test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { hold, toPhotos } from '../home/library-finger';

/** Two of three photos picked by a finger, and the dialog from their menu: every button a finger's size, nothing cut. */
export async function exportByFinger(page: Page) {
  // A long way for one finger on a slow machine.
  test.setTimeout(90_000);
  // A device whose pages write in no folder.
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
  await page.goto('/');
  await importDrawn(
    page,
    [120, 90, 60].map((level, i) => ({
      name: `gray-${i}.png`,
      width: 640,
      height: 420,
      color: `rgb(${level} ${level} ${level})`,
    })),
  );
  const { press } = libraryOf(page);
  await toPhotos(page);
  await hold(page, press('gray-0.png'));
  await press('gray-1.png').tap();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Export…' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Export' });
  await expect(dialog.locator('[data-export-preview]')).toHaveAttribute(
    'aria-busy',
    'false',
    { timeout: 20_000 },
  );
  // Every part of it that may show is open.
  await dialog.getByRole('combobox', { name: 'Watermark' }).tap();
  await page.getByRole('option', { name: 'Text', exact: true }).tap();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the dialog by finger');
  for (const button of await dialog.locator('button:visible').all()) {
    if (
      await button.evaluate((each) =>
        each.matches('[role=checkbox],[role=switch],[data-slot=dialog-close]'),
      )
    ) {
      continue;
    }
    const box = await button.boundingBox();
    expect(
      box?.height ?? 0,
      (await button.getAttribute('aria-label')) ?? (await button.innerText()),
    ).toBeGreaterThanOrEqual(43);
  }
  return dialog;
}
