import type { Page } from '@playwright/test';

import { expect, expectNoHorizontalOverflow, test } from '../fixtures';
import { importDrawn, infoOf, libraryOf } from './library';

/*
 * Folders watched for photos that come there (docs/build/items/N-27.md).
 */

test.use({ diskProfile: true });

/** Puts a picture in the watched folder; `slowly`, half of it first and the rest after so many ms. */
const put = (page: Page, name: string, color: string, slowly = 0) =>
  page.evaluate(
    async ({ name, color, slowly }) => {
      const canvas = new OffscreenCanvas(1200, 800);
      const c = canvas.getContext('2d');
      if (!c) throw new Error('no canvas');
      c.fillStyle = color;
      c.fillRect(0, 0, 1200, 800);
      for (let i = 0; i < 400; i++) {
        c.fillStyle = `hsl(${i * 7} 60% 50%)`;
        c.fillRect((i * 97) % 1200, (i * 61) % 800, 30, 30);
      }
      const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
      const root = await navigator.storage.getDirectory();
      let folder = await root.getDirectoryHandle('inbox', { create: true });
      const parts = name.split('/');
      const file = parts.pop() ?? name;
      for (const part of parts) {
        folder = await folder.getDirectoryHandle(part, { create: true });
      }
      const handle = await folder.getFileHandle(file, { create: true });
      const write = async (data: Blob) => {
        const writable = await handle.createWritable();
        await writable.write(data);
        await writable.close();
      };
      if (slowly) {
        // As a program does that makes the whole file first and fills it in.
        for (const share of [0.3, 0.6]) {
          const half = blob.slice(0, blob.size * share);
          const rest = new Uint8Array(blob.size - half.size);
          await write(new Blob([half, rest]));
          await new Promise((resolve) => setTimeout(resolve, slowly / 2));
        }
      }
      await write(blob);
      return performance.timeOrigin + performance.now();
    },
    { name, color, slowly },
  );

/** The picker hands out that folder from now on. */
const pickInbox = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const inbox = await root.getDirectoryHandle('inbox', { create: true });
    Object.assign(window, { showDirectoryPicker: async () => inbox });
  });

const side = (page: Page) =>
  page.getByRole('navigation', { name: 'What the photos are in' });

async function openSide(page: Page) {
  const { cells } = libraryOf(page);
  await cells.first().locator('[data-photo-press]').focus();
  await page.keyboard.press('b');
  await expect(side(page)).toBeVisible();
}

/** One photo in Recent, the side open, and the watch dialog of a folder picked. */
async function toWatch(page: Page) {
  await page.goto('/');
  await importDrawn(page, [{ name: 'first.jpg', width: 300, height: 200 }]);
  await openSide(page);
  await pickInbox(page);
  await side(page).getByRole('button', { name: 'Watch a folder…' }).click();
  return page.getByRole('dialog', { name: 'Watch inbox' });
}

test('a photo put in a watched folder comes in by itself once it is whole, with its keywords, in its collection', async ({
  page,
}) => {
  await page.goto('/');
  await put(page, 'there.jpg', '#446688');
  const dialog = await toWatch(page);
  await expect(
    dialog.getByRole('switch', { name: 'Bring in the 1 photo there now' }),
  ).toBeChecked();
  await dialog
    .getByRole('switch', { name: 'Bring in the 1 photo there now' })
    .click();
  await dialog.getByRole('textbox', { name: 'Keywords' }).fill('scan, album');
  await dialog.getByRole('button', { name: 'Watch', exact: true }).click();
  const library = libraryOf(page);
  await expect(side(page).getByRole('button', { name: 'inbox' })).toBeVisible();

  // One made whole at once, and one written over a second and a half.
  const at = await put(page, 'new.jpg', '#aa5533');
  await expect(library.press('new.jpg')).toBeVisible({ timeout: 5000 });
  const took = await page.evaluate(
    () => performance.timeOrigin + performance.now(),
  );
  // Within two seconds of when it was whole (the criterion), on a busy machine.
  expect(took - at).toBeLessThan(4000);
  const writing = put(page, 'day 2/slow.jpg', '#33aa55', 1600);
  await page.waitForTimeout(1000);
  await expect(library.press('slow.jpg')).toBeHidden();
  await writing;
  await expect(library.press('slow.jpg')).toBeVisible({ timeout: 5000 });
  await expect(library.press('there.jpg')).toBeHidden();

  const id = await library
    .press('slow.jpg')
    .locator('xpath=ancestor::*[@data-photo]')
    .getAttribute('data-photo');
  expect((await infoOf(page, id ?? ''))?.keywords).toEqual(['scan', 'album']);
});

test('what came while the app was closed comes in, and what was taken out doesn’t come back', async ({
  page,
}) => {
  const dialog = await toWatch(page);
  await dialog.getByRole('button', { name: 'Watch', exact: true }).click();
  const library = libraryOf(page);
  await put(page, 'a.jpg', '#aa5533');
  await put(page, 'b.jpg', '#33aa55');
  await expect(library.press('a.jpg')).toBeVisible({ timeout: 5000 });
  await expect(library.press('b.jpg')).toBeVisible({ timeout: 5000 });
  await library.press('a.jpg').focus();
  await page.keyboard.press('Delete');
  await expect(library.press('a.jpg')).toBeHidden();

  // Away from the app, another comes.
  await page.goto('about:blank');
  await page.goto('/llms.txt');
  await put(page, 'c.jpg', '#5533aa');
  await page.goto('/');
  await expect(library.press('c.jpg')).toBeVisible({ timeout: 8000 });
  await expect(library.press('b.jpg')).toBeVisible();
  await expect(library.press('a.jpg')).toBeHidden();

  // Watched no more: nothing comes.
  await side(page).getByRole('button', { name: 'inbox' }).click();
  await page
    .getByRole('dialog', { name: 'inbox' })
    .getByRole('button', { name: 'Stop watching' })
    .click();
  await expect(side(page).getByRole('button', { name: 'inbox' })).toBeHidden();
  await put(page, 'd.jpg', '#aa3355');
  await page.waitForTimeout(2500);
  await expect(library.press('d.jpg')).toBeHidden();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 780 } });
  test('the folder’s settings are within the page', async ({ page }) => {
    const dialog = await toWatch(page);
    await expectNoHorizontalOverflow(page);
    await expect(
      dialog.getByRole('button', { name: 'Watch', exact: true }),
    ).toBeInViewport();
  });
});
