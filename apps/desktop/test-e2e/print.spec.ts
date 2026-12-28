import type { ElectronApplication, Page } from '@playwright/test';

import { expect, openPhotos, solidPhoto, test } from './fixtures';

/*
 * Pages printed through the system's dialog (docs/build/items/S-46.md): the
 * app tells it the paper its pages are, no margins of its own, and what
 * came of it is said.
 */

const BLUE: [number, number, number] = [40, 60, 200];

type Asked = Electron.WebContentsPrintOptions & { sheets: number };

/** The system's dialog answered in place of the person: printed, or why not. */
async function answerPrint(app: ElectronApplication, why: string | null) {
  await app.evaluate(({ BrowserWindow }, why) => {
    const { webContents } = BrowserWindow.getAllWindows()[0];
    const asked: unknown[] = [];
    (globalThis as { printed?: unknown[] }).printed = asked;
    webContents.print = (options, done) => {
      void webContents
        .executeJavaScript(
          "document.querySelectorAll('[data-print-pages] img').length",
        )
        .then((sheets) => {
          asked.push({ ...options, sheets });
          done?.(why === null, why ?? '');
        });
    };
  }, why);
  return () =>
    app.evaluate(() => (globalThis as { printed?: Asked[] }).printed ?? []);
}

const sheet = (page: Page) =>
  page.locator('[data-slot="dialog-content"][data-open]');

const choose = async (page: Page, what: string, option: string) => {
  await sheet(page).getByRole('combobox', { name: what, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

test('the system prints on paper of the pages’ size, and a print canceled or failed is said for what it is', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('one.png', 90, 60, BLUE)]);
  const print = async () => {
    await page.keyboard.press('ControlOrMeta+P');
    await expect(sheet(page)).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Print…' }).click();
  };
  const notices = page.locator('[data-slot="toast"]');

  // The keys, the paper, and a system that prints.
  await page.keyboard.press('ControlOrMeta+P');
  await choose(page, 'Size', '4×6');
  await sheet(page).getByRole('switch', { name: 'Lying' }).click();
  const printed = await answerPrint(app, null);
  await sheet(page).getByRole('button', { name: 'Print…' }).click();
  await expect.poll(async () => (await printed()).length).toBe(1);
  // Six by four inches, in microns: the paper upright, and lying said apart.
  expect((await printed())[0]).toEqual({
    silent: false,
    printBackground: true,
    pageSize: { width: 101_600, height: 152_400 },
    landscape: true,
    margins: { marginType: 'none' },
    sheets: 1,
  });
  await expect(page.locator('[data-print-pages]')).toHaveCount(0);

  // Canceled: nothing went wrong, and nothing is said.
  const canceled = await answerPrint(app, 'Print job canceled');
  await print();
  await expect.poll(async () => (await canceled()).length).toBe(1);
  await expect(page.locator('[data-print-pages]')).toHaveCount(0);
  await expect(notices).toHaveCount(0);

  // It couldn't: said, with why.
  const failed = await answerPrint(app, 'Print job failed');
  await print();
  await expect.poll(async () => (await failed()).length).toBe(1);
  const said = notices.filter({ hasText: 'Couldn’t print' });
  await expect(said).toContainText('Print job failed');
  await expect(said).not.toContainText('remote method');
});
