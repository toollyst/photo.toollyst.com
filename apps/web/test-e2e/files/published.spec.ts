import type { Page } from '@playwright/test';

import { expect, expectNoHorizontalOverflow, test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { grays, notice } from './put-on-photos';

/*
 * A folder photos were exported to and is kept up with
 * (docs/build/items/N-26.md): those edited since go again, in the places of
 * their files, and a file something else changed there is asked about.
 */

test.use({ diskProfile: true });

const FOLDER = 'My prints';

const withFolder = (page: Page) =>
  page.addInitScript((name) => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(name, {
          create: true,
        }),
    });
  }, FOLDER);

/** When each file of the folder was last written, and how large it is. */
const files = (page: Page) =>
  page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle(name);
    const all: Record<string, string> = {};
    for await (const each of folder.values()) {
      if (each.kind !== 'file') continue;
      const file = await (each as FileSystemFileHandle).getFile();
      all[each.name] = `${file.size}@${file.lastModified}`;
    }
    return all;
  }, FOLDER);

/** Something else writes over a file there. */
const changeFile = (page: Page, name: string) =>
  page.evaluate(
    async ({ folder, name }) => {
      const root = await navigator.storage.getDirectory();
      const at = await root.getDirectoryHandle(folder);
      const writing = await (await at.getFileHandle(name)).createWritable();
      await writing.write('retouched elsewhere');
      await writing.close();
    },
    { folder: FOLDER, name },
  );

const row = (page: Page) =>
  page
    .getByRole('navigation', { name: 'What the photos are in' })
    .getByRole('button', { name: new RegExp(`^${FOLDER}`) });

/** Edits a photo on Home: a little lighter. */
async function lighten(page: Page, name: string) {
  const library = libraryOf(page);
  await library.press(name).focus();
  await page.keyboard.press('d');
  const panel = page.locator('[data-little-panel]');
  await panel
    .getByRole('button', { name: 'Exposure: much more', exact: true })
    .click();
  await expect(panel).toHaveAttribute('aria-busy', 'false');
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);
}

test('those edited since go again, and a file changed there is asked about', async ({
  page,
}) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(page, grays(80, 120, 160));
  const library = libraryOf(page);
  await library.press('gray-0').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+Shift+e');
  const dialog = page.getByRole('dialog', { name: 'Export', exact: true });
  await dialog.getByRole('button', { name: 'Pick a folder…' }).click();
  await dialog
    .getByRole('checkbox', { name: /^Keep up with this folder/ })
    .click();
  await dialog.getByRole('button', { name: 'Export 3 photos' }).click();
  await expect(notice(page, '3 files exported')).toBeVisible();
  const first = await files(page);
  const names = Object.keys(first).sort();
  expect(names).toHaveLength(3);
  const fileOf = (name: string) =>
    names.find((each) => each.startsWith(name)) ?? '';

  await page.keyboard.press('Escape');
  // The library's keys wait for the dialog to be gone.
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('b');
  await expect(row(page)).toHaveText(FOLDER);
  await row(page).click();
  const folder = page.getByRole('dialog', { name: FOLDER });
  await expect(
    folder.getByText('Its 3 photos are as they are here.'),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await lighten(page, 'gray-1');
  await expect(row(page)).toHaveText(`${FOLDER}1`);
  await row(page).click();
  await expectNoHorizontalOverflow(page);
  await folder.getByRole('button', { name: 'Export 1 photo again' }).click();
  await expect(
    folder.getByText('Its 3 photos are as they are here.'),
  ).toBeVisible();
  const second = await files(page);
  for (const name of names) {
    if (name === fileOf('gray-1')) expect(second[name]).not.toBe(first[name]);
    else expect(second[name]).toBe(first[name]);
  }
  await page.keyboard.press('Escape');

  // Two edited since, the file of one changed by something else.
  await lighten(page, 'gray-1');
  await lighten(page, 'gray-2');
  await changeFile(page, fileOf('gray-1'));
  const theirs = (await files(page))[fileOf('gray-1')];
  // All of it is kept: after a reload too.
  await page.reload();
  await expect(row(page)).toHaveText(`${FOLDER}2`);
  await row(page).click();
  await folder.getByRole('button', { name: 'Export 2 photos again' }).click();
  await expect(
    folder.getByRole('list', { name: 'Files changed in the folder' }),
  ).toHaveText(fileOf('gray-1'));
  expect(await files(page)).toMatchObject({
    [fileOf('gray-2')]: first[fileOf('gray-2')],
  });
  await folder.getByRole('button', { name: 'Leave them' }).click();
  await expect(
    folder.getByText('Its 3 photos are as they are here.'),
  ).toBeVisible();
  const third = await files(page);
  expect(third[fileOf('gray-1')]).toBe(theirs);
  expect(third[fileOf('gray-2')]).not.toBe(first[fileOf('gray-2')]);

  // Theirs is written over when that is what is wanted, and the folder let be.
  await changeFile(page, fileOf('gray-0'));
  await folder.getByRole('button', { name: 'Export all again' }).click();
  await folder.getByRole('button', { name: 'Write over them' }).click();
  await expect
    .poll(async () => (await files(page))[fileOf('gray-1')])
    .not.toBe(theirs);
  await expect(
    folder.getByRole('button', { name: 'Keep up no more' }),
  ).toBeEnabled();
  await folder.getByRole('button', { name: 'Keep up no more' }).click();
  await expect(folder).toHaveCount(0);
  await expect(row(page)).toHaveCount(0);
  expect(Object.keys(await files(page)).sort()).toEqual(names);
});
