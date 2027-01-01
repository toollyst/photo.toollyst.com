import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

import {
  answerDialogs,
  expect,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * The library, and its photos, carried to another computer on a disk
 * (docs/build/items/N-27.md).
 */

const photo = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: new RegExp(`^${name}`) });

const menu = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
};

const shown = (page: Page) => page.locator('[data-slot="dialog-content"]');

/** What the page's own picker is given: a folder, or a file. */
async function given(page: Page, path: string, press: () => Promise<void>) {
  const chooser = page.waitForEvent('filechooser');
  await press();
  await (await chooser).setFiles(path);
}

test('the library and its photos go on a disk, and are on another computer as they were', async ({
  launch,
}) => {
  const root = tempFolder('photo-library-');
  const [mine, usb] = [join(root, 'mine'), join(root, 'usb')];
  mkdirSync(join(mine, 'b'), { recursive: true });
  mkdirSync(usb);
  const bytes = (color: [number, number, number]) =>
    solidPhoto('x.png', 900, 600, color).buffer;
  writeFileSync(join(mine, 'x.png'), bytes([200, 60, 60]));
  writeFileSync(join(mine, 'b', 'x.png'), bytes([60, 60, 200]));

  const first = await launch();
  await given(first.page, mine, () => menu(first.page, 'A folder'));
  await first.page
    .getByRole('dialog', { name: 'Import photos' })
    .getByRole('button', { name: 'Import 2 photos' })
    .click();
  await expect(photo(first.page, 'x.png')).toHaveCount(2);
  await photo(first.page, 'x.png').first().focus();
  await first.page.keyboard.press('4');
  await expect(photo(first.page, 'x.png').first()).toHaveAccessibleName(
    /4 stars/,
  );
  await answerDialogs(first.app, { open: [usb], save: null });
  await menu(first.page, 'Export the library…');
  await shown(first.page)
    .getByRole('switch', { name: 'The photos themselves too' })
    .click();
  await shown(first.page)
    .getByRole('button', { name: 'Choose a folder…' })
    .click();
  await expect(
    first.page.getByText('2 photos are in the library’s file'),
  ).toBeVisible();
  await quit(first.app);
  const [folder, file] = readdirSync(usb).sort();
  expect(file).toBe(`${folder}.toollyst-photos`);
  // Two of a name, each with its own.
  expect(readdirSync(join(usb, folder)).sort()).toEqual(['2', 'x.png']);
  rmSync(mine, { recursive: true });

  const other = await launch({ dataFolder: tempFolder('photo-other-') });
  await expect(other.page.locator('[data-photo]')).toHaveCount(0);
  await given(other.page, join(usb, file), () =>
    menu(other.page, 'A library’s file…'),
  );
  const dialog = shown(other.page);
  await dialog.getByRole('button', { name: 'Bring in' }).click();
  await expect(dialog).toContainText('2 photos came in.');
  await given(other.page, usb, () =>
    dialog.getByRole('button', { name: 'Look in a folder…' }).click(),
  );
  await expect(dialog).toContainText('2 were found.');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(
    photo(other.page, 'x.png').filter({ visible: true }),
  ).toHaveCount(2);
  await expect(
    other.page.getByRole('button', { name: /^x\.png.*4 stars/ }),
  ).toBeVisible();
  await photo(other.page, 'x.png').first().dblclick();
  await expect(
    other.page.getByRole('region', { name: 'Canvas' }),
  ).toBeVisible();
  await expect(other.page.getByText('The photo changed')).toHaveCount(0);
  await expect(other.page.getByText('isn’t where it was')).toHaveCount(0);
});
