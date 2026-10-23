import type { ElectronApplication, Page } from '@playwright/test';

import { expect, openPhotos, photoName, solidPhoto, test } from './fixtures';

/*
 * Back and Forward in the app (RT-110): the studio keeps a history (Home,
 * then the photos opened from it), and the app moves through it as a
 * browser would: Go › Back and Forward with their keys from the keymap,
 * a mouse's side buttons and a trackpad's swipe.
 */

const BLUE: [number, number, number] = [40, 60, 200];

/** Clicks one of the menu's items by its id. */
const clickItem = (app: ElectronApplication, id: string) =>
  app.evaluate(({ Menu }, id) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(id);
    if (!item) throw new Error(`No ${id} in the menu.`);
    item.click();
  }, id);

/** Something the window gets from the system: a swipe, a mouse's button. */
const fromSystem = (
  app: ElectronApplication,
  event: 'swipe' | 'app-command',
  what: string,
) =>
  app.evaluate(
    ({ BrowserWindow }, [event, what]) => {
      BrowserWindow.getAllWindows()[0]?.emit(event, {}, what);
    },
    [event, what] as const,
  );

const home = (page: Page) => page.getByRole('region', { name: 'Home' });

test('Back and Forward move between Home and a photo, from the menu, the mouse and the trackpad', async ({
  launch,
}) => {
  const { app, page } = await launch();
  // Wide pictures: short cards, so Home scrolls a little and a card shows.
  await openPhotos(page, [
    solidPhoto('first.png', 600, 300, BLUE),
    solidPhoto('second.png', 600, 300, BLUE),
  ]);
  await page.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(home(page)).toBeVisible();

  // The keys are the keymap's, shown on the menu.
  const keys = await app.evaluate(({ Menu }) =>
    ['back', 'forward'].map(
      (id) => Menu.getApplicationMenu()?.getMenuItemById(id)?.accelerator,
    ),
  );
  expect(keys).toEqual(['CommandOrControl+Left', 'CommandOrControl+Right']);

  // Home scrolled down, then a photo opened from it.
  const scroller = page.locator('.home-scroll');
  const at = await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  expect(at).toBeGreaterThan(0);
  const card = page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: /^first\.png/ });
  // A click as is, without scrolling Home to the card first.
  await card.dispatchEvent('click');
  await expect(photoName(page)).toHaveText('first.png');

  // Go › Back: Home as it was scrolled; Go › Forward: the same photo.
  await clickItem(app, 'back');
  await expect(home(page)).toBeVisible();
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(at);
  await clickItem(app, 'forward');
  await expect(photoName(page)).toHaveText('first.png');

  // A trackpad's swipe between pages.
  await fromSystem(app, 'swipe', 'left');
  await expect(home(page)).toBeVisible();
  await fromSystem(app, 'swipe', 'right');
  await expect(photoName(page)).toHaveText('first.png');

  // A mouse's back and forward buttons (Windows, Linux).
  await fromSystem(app, 'app-command', 'browser-backward');
  await expect(home(page)).toBeVisible();
  await fromSystem(app, 'app-command', 'browser-forward');
  await expect(photoName(page)).toHaveText('first.png');

  // A Mac mouse's side buttons reach the page as buttons 3 and 4.
  await page.mouse.move(200, 200);
  await page.evaluate(() =>
    window.dispatchEvent(new MouseEvent('mouseup', { button: 3 })),
  );
  await expect(home(page)).toBeVisible();
  await page.evaluate(() =>
    window.dispatchEvent(new MouseEvent('mouseup', { button: 4 })),
  );
  await expect(photoName(page)).toHaveText('first.png');
});

test('Back and Forward are in Settings › Keys, and a new key goes on the menu', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await clickItem(app, 'settings');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('tab', { name: 'Keys' }).click();
  const keys = settings.getByRole('tabpanel', { name: 'Keys' });
  await expect(keys).toContainText('Back⌘←');
  await expect(keys).toContainText('Forward⌘→');
  await keys.getByRole('button', { name: /^Back / }).click();
  await page.keyboard.press('Meta+Shift+B');
  await expect
    .poll(() =>
      app.evaluate(
        ({ Menu }) =>
          Menu.getApplicationMenu()?.getMenuItemById('back')?.accelerator,
      ),
    )
    .toBe('Shift+CommandOrControl+B');
});
