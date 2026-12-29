import type { ElectronApplication, Page } from '@playwright/test';

import { clickMenu, expect, openPhotos, solidPhoto, test } from './fixtures';

/*
 * Edit › Select All (docs/build/items/S-20.md): the text of the field the
 * keyboard is in, else the whole photo; its key is the keymap's, and one
 * press of it is one undo whoever answers it first.
 */

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

const selectAll = (app: ElectronApplication) =>
  clickMenu(app, 'Edit', 'Select All');
const accelerator = (app: ElectronApplication) =>
  app.evaluate(
    ({ Menu }) =>
      Menu.getApplicationMenu()?.getMenuItemById('select-all')?.accelerator,
  );

const title = (page: Page) =>
  page.locator('[data-column]').getByRole('heading', { level: 2 });

test('Edit › Select All takes the photo, or the text the keyboard is in', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('sea.png', 600, 400, [40, 60, 200])]);
  await expect(title(page)).toBeVisible();
  expect(await accelerator(app)).toBe('CommandOrControl+A');

  await selectAll(app);
  await expect(title(page)).toHaveText('Selection · Everything');
  // Asked again it is no more: one Undo takes it back.
  await selectAll(app);
  // The menu's word reaches the window by itself, and shows nothing here.
  await page.waitForTimeout(300);
  await page.keyboard.press(`${MOD}+z`);
  await expect(title(page)).not.toHaveText('Selection · Everything');
  await page.keyboard.press(`${MOD}+a`);
  await expect(title(page)).toHaveText('Selection · Everything');
  await page.keyboard.press(`${MOD}+z`);
  await expect(title(page)).not.toHaveText('Selection · Everything');

  // In a field it is the field's text, and the photo is let be.
  await page.keyboard.press('m');
  const column = page.locator('[data-column]');
  await column
    .getByRole('combobox', { name: 'Its shape' })
    .selectOption({ label: 'Pixels' });
  const width = column.getByRole('spinbutton', { name: 'Width', exact: true });
  await width.fill('321');
  await selectAll(app);
  // The menu's word reaches the window by itself: once it has, the text is what is selected.
  await expect
    .poll(() => page.evaluate(() => getSelection()?.toString()))
    .toBe('321');
  await page.keyboard.type('7');
  await expect(width).toHaveValue('7');
  await expect(title(page)).toHaveText('Rectangle');
});
