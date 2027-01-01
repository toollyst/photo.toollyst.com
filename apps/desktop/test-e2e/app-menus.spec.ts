import type { ElectronApplication } from '@playwright/test';

import { clickMenu, expect, openPhotos, solidPhoto, test } from './fixtures';

/*
 * The app's own menus have what the editor can do with the photo
 * (docs/build/items/S-90.md): the finder's commands, those that can't be
 * done now grayed, each with the person's own key.
 */

/** A line of a menu: whether it can be pressed, and its key. */
const line = (app: ElectronApplication, menu: string, item: string) =>
  app.evaluate(
    ({ Menu }, { menu, item }) => {
      const found = Menu.getApplicationMenu()
        ?.items.find((candidate) => candidate.label === menu)
        ?.submenu?.items.find((candidate) => candidate.label === item);
      return found
        ? { enabled: found.enabled, key: found.accelerator ?? null }
        : null;
    },
    { menu, item },
  );

test('Edit, Layer, Select and View do what the finder does, grayed where they can’t', async ({
  launch,
}) => {
  const { app, page } = await launch();
  // On Home they are there, and nothing can be done.
  await expect
    .poll(() => line(app, 'Layer', 'Duplicate'))
    .toMatchObject({ enabled: false });
  await expect
    .poll(() => line(app, 'View', 'Rulers'))
    .toMatchObject({ enabled: false });

  await openPhotos(page, [solidPhoto('sea.png', 600, 400, [40, 60, 200])]);
  await expect
    .poll(() => line(app, 'View', 'Rulers'))
    .toMatchObject({ enabled: true });
  // No layer is selected yet.
  expect(await line(app, 'Layer', 'Duplicate')).toMatchObject({
    enabled: false,
  });
  await clickMenu(app, 'Edit', 'Find a command');
  await page.keyboard.type('star');
  await page.keyboard.press('Enter');
  const rows = page
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect
    .poll(() => line(app, 'Layer', 'Duplicate'))
    .toMatchObject({ enabled: true });
  await clickMenu(app, 'Layer', 'Duplicate');
  await expect(rows).toHaveCount(3);
  await clickMenu(app, 'Edit', 'Undo');
  await expect(rows).toHaveCount(2);
  await clickMenu(app, 'Edit', 'Redo');
  await expect(rows).toHaveCount(3);
  await clickMenu(app, 'Select', 'Color');
  await expect(
    page.locator('[data-column]').getByRole('region', { name: 'Color' }),
  ).toBeVisible();
});

test('the menus show the keys as the person bound them', async ({ launch }) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('sea.png', 600, 400, [40, 60, 200])]);
  const group = () => line(app, 'Layer', 'Group layers');
  await expect.poll(group).toMatchObject({ key: 'CommandOrControl+G' });
  await page.evaluate(() =>
    localStorage.setItem(
      'toollyst:keymap',
      JSON.stringify({ 'layer.group': ['shift+mod+h'] }),
    ),
  );
  await page.reload();
  await expect.poll(group).toMatchObject({ key: 'Shift+CommandOrControl+H' });
});

test('two fingers turned on a trackpad turn the view, past what a pinch is off by', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('sea.png', 600, 400, [40, 60, 200])]);
  const turn = (degrees: number) =>
    app.evaluate(({ BrowserWindow }, by) => {
      // Counter-clockwise, as macOS says it.
      BrowserWindow.getAllWindows()[0]?.emit('rotate-gesture', {}, by);
    }, degrees);
  const turned = page.locator('[data-turned]');
  for (const by of [-4, -4, 0]) await turn(by);
  await turn(-10);
  await expect(turned).toHaveCount(0);
  for (const by of [-10, -12, 0]) await turn(by);
  await expect(
    page.locator('[data-turn-bar]').getByRole('textbox'),
  ).toHaveValue('20');
});
