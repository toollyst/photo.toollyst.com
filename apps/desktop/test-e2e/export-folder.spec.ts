import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';

import type { Page } from '@playwright/test';

import {
  answerDialogs,
  expect,
  openPhotos,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * An export's files on this computer's disk (docs/build/items/S-45.md):
 * in the folder the person picks in the system's dialog, there again after
 * the app was closed, shown in the file manager; what the system won't
 * write is said.
 */

const RED: [number, number, number] = [200, 40, 40];
const BLUE: [number, number, number] = [40, 60, 200];

const sheet = (page: Page) => page.locator('[data-slot="dialog-content"]');
const notice = (page: Page, title: string) =>
  page.locator('[data-slot="toast"]').filter({ hasText: title });

test('files go in the picked folder, whole, and again after a restart; Show shows them', async ({
  launch,
}) => {
  const root = tempFolder('photo-exports-');
  const folder = join(root, 'For the client');
  mkdirSync(folder);
  const log = join(root, 'shown.txt');
  const first = await launch({ env: { PHOTO_DESKTOP_OPEN_LOG: log } });
  await openPhotos(first.page, [
    solidPhoto('one.png', 60, 40, RED),
    solidPhoto('two.png', 60, 40, BLUE),
  ]);
  const dialogs = await answerDialogs(first.app, {
    open: [folder],
    save: null,
  });
  await first.page.keyboard.press('ControlOrMeta+Shift+E');
  await expect(sheet(first.page)).toBeVisible();
  await sheet(first.page)
    .getByRole('button', { name: 'Pick a folder…' })
    .click();
  await expect(sheet(first.page).locator('[data-export-folder]')).toHaveText(
    'For the client',
  );
  await sheet(first.page)
    .getByRole('button', { name: 'Export 1 photo' })
    .click();
  await expect(notice(first.page, '1 file exported')).toBeVisible();
  expect(await dialogs.asked()).toHaveLength(1);
  // Nothing half written beside it.
  expect(readdirSync(folder)).toEqual(['two.jpg']);
  expect(readFileSync(join(folder, 'two.jpg')).subarray(0, 2)).toEqual(
    Buffer.from([0xff, 0xd8]),
  );
  await notice(first.page, '1 file exported')
    .getByRole('button', { name: 'Show' })
    .click();
  await expect
    .poll(() => existsSync(log) && readFileSync(log, 'utf8').trim())
    .toBe(join(folder, 'two.jpg'));
  await quit(first.app);

  // The folder is picked once: the next export goes in it, nothing asked.
  const again = await launch();
  const asked = await answerDialogs(again.app, { open: null, save: null });
  await openPhotos(again.page, [solidPhoto('three.png', 60, 40, RED)]);
  await again.page.getByRole('button', { name: 'Export', exact: true }).click();
  await again.page.getByRole('button', { name: 'As last time' }).click();
  await expect(notice(again.page, '1 file exported')).toBeVisible();
  expect(await asked.asked()).toEqual([]);
  expect(readdirSync(folder).sort()).toEqual(['three.jpg', 'two.jpg']);
});

test('a folder that is gone is asked for again; a place that can’t be written is said', async ({
  launch,
}) => {
  const root = tempFolder('photo-exports-');
  const folder = join(root, 'Soon gone');
  mkdirSync(folder);
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('one.png', 60, 40, RED)]);
  await answerDialogs(app, { open: [folder], save: null });
  await page.keyboard.press('ControlOrMeta+Shift+E');
  await sheet(page).getByRole('button', { name: 'Export 1 photo' }).click();
  await expect(notice(page, '1 file exported')).toBeVisible();
  expect(readdirSync(folder)).toEqual(['one.jpg']);

  rmSync(folder, { recursive: true });
  const other = join(root, 'Another');
  mkdirSync(other);
  const dialogs = await answerDialogs(app, {
    open: [other],
    save: join(root, 'no such folder', 'one.jpg'),
  });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'As last time' }).click();
  await expect.poll(() => readdirSync(other)).toEqual(['one.jpg']);
  expect(await dialogs.asked()).toHaveLength(1);

  // Save…, in the popover, where nothing can be written: said, not silent.
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Save…' }).click();
  await expect(notice(page, 'Couldn’t export the photo')).toContainText(
    'The folder is not there any more.',
  );
});
