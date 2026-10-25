import type { ElectronApplication, Page } from '@playwright/test';

import {
  expect,
  layerRows,
  openPhotos,
  photoName,
  quit,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Closing the window or quitting (RT-170): the app asks the editor first.
 * It writes what waits to be kept and, when closing would still lose
 * something, says why in its leave dialog: what the web asks with the
 * browser's "Leave site?", which an Electron window can't show.
 */

const BLUE: [number, number, number] = [40, 60, 200];

/** The window's close button. */
const closeWindow = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.close(),
  );

/** ⌘Q. */
const quitApp = (app: ElectronApplication) =>
  app.evaluate(({ app }) => app.quit());

const windows = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);

/** Opens a photo and adds a text layer to it (T). */
async function openEdited(page: Page) {
  await openPhotos(page, [solidPhoto('calm.png', 64, 64, BLUE)]);
  await page.keyboard.press('t');
  await expect(layerRows(page)).toHaveCount(2);
}

test('closing the window or quitting with Recent off asks first, and Stay keeps the photo', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await page.evaluate(() => localStorage.setItem('toollyst:works', 'off'));
  await page.reload();
  await openEdited(page);
  const ask = page.getByRole('alertdialog', { name: 'Recent is off' });

  await closeWindow(app);
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('calm.png');
  await expect(ask.getByRole('button', { name: 'Close anyway' })).toBeVisible();
  await ask.getByRole('button', { name: 'Stay' }).click();
  await expect(ask).toBeHidden();
  expect(await windows(app)).toBe(1);
  await expect(layerRows(page)).toHaveCount(2);

  // ⌘Q asks too; Quit anyway quits.
  await quitApp(app);
  await expect(ask).toBeVisible();
  await Promise.all([
    page.waitForEvent('close'),
    ask.getByRole('button', { name: 'Quit anyway' }).click(),
  ]);
});

test('closing asks nothing when nothing would be lost', async ({ launch }) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('calm.png', 64, 64, BLUE)]);
  await Promise.all([page.waitForEvent('close'), closeWindow(app)]);
});

test('quitting right after an edit keeps it in Recent', async ({ launch }) => {
  const first = await launch();
  await openEdited(first.page);
  // At once: the edit still waits to be written when ⌘Q comes.
  await Promise.all([first.page.waitForEvent('close'), quitApp(first.app)]);
  await quit(first.app);

  const { page } = await launch();
  await page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: /calm\.png/ })
    .first()
    .click();
  await expect(photoName(page)).toHaveText('calm.png');
  await expect(layerRows(page)).toHaveCount(2);
});

test('Turn on Recent while quitting keeps the edits before the app goes, and the dialog counts every photo at stake', async ({
  launch,
}) => {
  const first = await launch();
  await first.page.evaluate(() =>
    localStorage.setItem('toollyst:works', 'off'),
  );
  await first.page.reload();
  // Two photos edited, one after the other (Home in between).
  await openPhotos(first.page, [solidPhoto('other.png', 64, 64, BLUE)]);
  await first.page.keyboard.press('t');
  await expect(layerRows(first.page)).toHaveCount(2);
  await first.page.getByRole('button', { name: 'Toollyst Photo' }).click();
  const ask = first.page.getByRole('alertdialog', { name: 'Recent is off' });
  await ask.getByRole('button', { name: 'Leave anyway' }).click();
  await openEdited(first.page);

  await quitApp(first.app);
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('One more photo would lose something too.');
  await Promise.all([
    first.page.waitForEvent('close'),
    ask.getByRole('button', { name: 'Turn on Recent' }).click(),
  ]);
  await quit(first.app);

  const { page } = await launch();
  const recent = page.getByRole('list', { name: 'Recent' });
  await expect(recent.getByRole('button', { name: /other\.png/ })).toHaveCount(
    1,
  );
  await recent
    .getByRole('button', { name: /calm\.png/ })
    .first()
    .click();
  await expect(photoName(page)).toHaveText('calm.png');
  await expect(layerRows(page)).toHaveCount(2);
});
