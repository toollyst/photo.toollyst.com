import type { ElectronApplication, Page } from '@playwright/test';

import {
  expect,
  keyShown,
  openPhotos,
  photoName,
  solidPhoto,
  test,
} from './fixtures';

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

/** Go › Back and Forward's keys on the menu, and whether the menu takes them. */
const menuKeys = (app: ElectronApplication) =>
  app.evaluate(({ Menu }) =>
    ['back', 'forward'].map((id) => {
      const item = Menu.getApplicationMenu()?.getMenuItemById(id);
      return item?.accelerator
        ? {
            accelerator: item.accelerator,
            registered: item.registerAccelerator,
          }
        : {};
    }),
  );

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

  // The keys are the keymap's, and the window's, not the menu's: a text
  // field has them too (RT-110). The menu shows them where it can do so
  // without taking them (not on a Mac).
  expect(await menuKeys(app)).toEqual(
    process.platform === 'darwin'
      ? [{}, {}]
      : [
          { accelerator: 'CommandOrControl+Left', registered: false },
          { accelerator: 'CommandOrControl+Right', registered: false },
        ],
  );

  // Home scrolled down, its cards there, then a photo opened from it.
  const card = page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: /^first\.png/ });
  await expect(card).toBeAttached();
  const scroller = page.locator('.home-scroll');
  const at = await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  expect(at).toBeGreaterThan(0);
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

  // A Mac mouse's side buttons reach the page as buttons 3 and 4; elsewhere
  // they are the app commands above.
  if (process.platform !== 'darwin') return;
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
  await expect(keys).toContainText(`Back${keyShown('⌘←')}`);
  await expect(keys).toContainText(`Forward${keyShown('⌘→')}`);
  await keys.getByRole('button', { name: /^Back / }).click();
  await page.keyboard.press('ControlOrMeta+Shift+B');
  await expect(keys).toContainText(`Back${keyShown('⇧⌘B')}`);
  if (process.platform !== 'darwin') {
    await expect
      .poll(async () => (await menuKeys(app))[0])
      .toEqual({ accelerator: 'Shift+CommandOrControl+B', registered: false });
  }
});

test('⌘← in a text field moves the caret and stays on the photo; outside one it goes Back (RT-110)', async ({
  launch,
}) => {
  const { page } = await launch();
  await openPhotos(page, [solidPhoto('first.png', 600, 300, BLUE)]);
  await page
    .getByRole('toolbar', { name: 'Tools' })
    .getByRole('button', { name: 'Text', exact: true })
    .click();
  const field = page
    .getByRole('toolbar', { name: 'Text' })
    .getByRole('textbox', { name: 'Text' });
  await field.fill('Hello there');
  await field.press('End');
  await field.press('ControlOrMeta+ArrowLeft');
  // The line's start on a Mac, the word's on Windows and Linux.
  await expect
    .poll(() => field.evaluate((el: HTMLInputElement) => el.selectionStart))
    .toBeLessThan('Hello there'.length);
  await field.press('ControlOrMeta+ArrowRight');
  await expect
    .poll(() => field.evaluate((el: HTMLInputElement) => el.selectionStart))
    .toBe('Hello there'.length);
  await expect(photoName(page)).toHaveText('first.png');
  await expect(home(page)).toBeHidden();

  // Out of the field, the same key goes Back, and its pair Forward.
  await field.blur();
  await page.keyboard.press('ControlOrMeta+ArrowLeft');
  await expect(home(page)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+ArrowRight');
  await expect(photoName(page)).toHaveText('first.png');
});
