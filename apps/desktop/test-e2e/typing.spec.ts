import type { Page } from '@playwright/test';

import { clickMenu, expect, openPhotos, solidPhoto, test } from './fixtures';

/*
 * Typing on the photo in the app (docs/build/items/S-60.md): the Edit menu
 * is the text's while one is typed in, and a font of this computer is found
 * and put on.
 */

const column = (page: Page) => page.locator('[data-column]');
const field = (page: Page) => page.locator('[data-typing-field]');
const picked = (page: Page) => page.locator('[data-letters-picked]');

test('the Edit menu cuts, copies and selects the letters of the text typed in', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('sea.png', 600, 400, [40, 60, 200])]);
  await expect(column(page)).toBeVisible();
  await page.keyboard.press('t');
  await page.getByLabel('Type on the photo').press('Enter');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('Hello there');
  await expect(field(page)).toHaveValue('Hello there');
  await clickMenu(app, 'Edit', 'Select All');
  // The letters, not the photo.
  await expect(picked(page)).toHaveAttribute('data-letters-picked', '0-11');
  // What the menu's Cut and Paste do in the window: a role's click in a test does nothing.
  const edit = (what: 'cut' | 'paste') =>
    app.evaluate(
      ({ BrowserWindow }, what) =>
        BrowserWindow.getAllWindows()[0].webContents[what](),
      what,
    );
  await edit('cut');
  await expect(field(page)).toHaveValue('');
  await edit('paste');
  await expect(field(page)).toHaveValue('Hello there');
  await edit('paste');
  await expect(field(page)).toHaveValue('Hello thereHello there');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
  await expect(
    column(page).getByRole('textbox', { name: 'Text', exact: true }),
  ).toHaveValue('Hello thereHello there');
});

test('a font installed on this computer is found and put on', async ({
  launch,
}) => {
  const { page } = await launch();
  await openPhotos(page, [solidPhoto('sea.png', 600, 400, [40, 60, 200])]);
  await page.keyboard.press('t');
  await page.getByLabel('Type on the photo').press('Enter');
  await page.keyboard.type('Hello');
  await column(page)
    .getByRole('button', { name: /^Font: / })
    .click();
  await page
    .getByRole('toolbar', { name: 'Fonts from' })
    .getByRole('button', { name: 'This device' })
    .click();
  // One every such machine has.
  const family =
    { darwin: 'Helvetica', win32: 'Arial' }[process.platform as string] ??
    'Liberation Sans';
  await page.getByRole('combobox', { name: 'Search fonts' }).fill(family);
  const found = page.getByRole('option').first();
  await expect(found).toContainText(family);
  await found.click();
  await page.keyboard.press('Escape');
  await expect(
    column(page).getByRole('button', { name: `Font: ${family}` }),
  ).toBeVisible();
  // Its own faces are its weights.
  await column(page).getByRole('combobox', { name: 'Weight' }).click();
  // The list of fonts, on its way out, lingers in a window nobody sees.
  await expect(page.locator('[data-slot="select-item"]').nth(1)).toBeVisible();
});
