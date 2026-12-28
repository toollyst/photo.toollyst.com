import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  expect,
  photoName,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * A folder of photos dropped on the app (docs/build/items/S-40.md): looked
 * over, brought in from where they are, never copied, and there again after
 * a restart.
 */

/** Drops a path on the window, as the system does. */
async function dropPath(app: ElectronApplication, path: string) {
  await app.evaluate(async ({ BrowserWindow }, path) => {
    const [window] = BrowserWindow.getAllWindows();
    const { debugger: cdp } = window.webContents;
    cdp.attach('1.3');
    const data = { items: [], files: [path], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop']) {
      await cdp.sendCommand('Input.dispatchDragEvent', {
        type,
        x: 300,
        y: 300,
        data,
      });
      // The page says it takes them a moment later, as a hand waits.
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    cdp.detach();
  }, path);
}

const hash = (path: string) =>
  createHash('sha256').update(readFileSync(path)).digest('hex');

/** Every file under a folder. */
const filesUnder = (at: string) =>
  readdirSync(at, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));

const photos = (page: Page) => page.locator('[data-photo]');

test('a folder dropped comes in from where it is, and opens again after a restart', async ({
  launch,
  dataFolder,
}) => {
  const root = join(tempFolder('photo-import-'), 'trip');
  for (const [i, name] of [
    'IMG_1.png',
    'IMG_2.png',
    'day 2/IMG_3.png',
  ].entries()) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    const { buffer } = solidPhoto(name, 320 + i, 240, [200, 80 + i * 40, 60]);
    writeFileSync(path, buffer);
  }
  const files = filesUnder(root);
  const before = files.map(hash);

  const first = await launch();
  await expect(
    first.page.getByRole('button', { name: /^Open a photo/ }),
  ).toBeVisible();
  await dropPath(first.app, root);
  const dialog = first.page.getByRole('dialog', { name: 'Import photos' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(3);
  await dialog.getByRole('button', { name: 'Import 3 photos' }).click();
  await expect(first.page.getByText('3 photos imported')).toBeVisible();
  await expect(photos(first.page)).toHaveCount(3);
  // The person's files are as they were, and none of them is in the app's.
  expect(files.map(hash)).toEqual(before);
  const own = new Set(filesUnder(dataFolder).map(hash));
  for (const each of before) expect(own.has(each)).toBe(false);
  await quit(first.app);

  const again = await launch();
  await expect(photos(again.page)).toHaveCount(3);
  // Looked at large from where the files are, and marked, none opened.
  await photos(again.page).first().locator('[data-photo-press]').focus();
  await again.page.keyboard.press('Space');
  const look = again.page.getByRole('dialog', { name: 'Looking at photos' });
  for (const name of ['IMG_1.png', 'IMG_2.png']) {
    await expect(look.getByRole('img', { name, exact: true })).toHaveAttribute(
      'data-from',
      'fit',
    );
    await again.page.keyboard.press('p');
    await again.page.keyboard.press('ArrowRight');
  }
  await again.page.keyboard.press('Escape');
  await expect(look).toBeHidden();
  await expect(again.page.locator('[data-photo] [data-marks]')).toHaveCount(2);
  await again.page
    .getByRole('button', { name: /^IMG_3\.png/ })
    .dispatchEvent('click');
  await expect(photoName(again.page)).toHaveText('IMG_3.png');
});
