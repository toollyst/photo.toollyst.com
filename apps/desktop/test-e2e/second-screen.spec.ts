import { clickMenu, expect, openPhotos, solidPhoto, test } from './fixtures';

/*
 * The photo in a second window of the app (docs/build/items/N-22.md): only
 * the editor's own opens, it has no way to the app's files, and it goes with
 * the editor's window. That it shows what is done is `whole-screen.spec.ts`
 * of the web.
 */

test('the photo in a second window: the one window the app lets open, apart from its files, gone with it', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('sea.png', 600, 400, [40, 60, 200])]);
  // The menus have the photo's own once the editor is there.
  await expect
    .poll(() =>
      app.evaluate(({ Menu }) =>
        JSON.stringify(
          Menu.getApplicationMenu()
            ?.items.find(({ label }) => label === 'View')
            ?.submenu?.items.map(({ label }) => label),
        ),
      ),
    )
    .toContain('The photo in a second window');
  const opened = app.waitForEvent('window');
  await clickMenu(app, 'View', 'The photo in a second window');
  const there = await opened;
  await expect(
    there.locator('[data-second-screen]').getByAltText('sea.png'),
  ).toBeVisible();
  await expect(there).toHaveTitle(/^sea\.png/);
  expect(await there.evaluate(() => 'photoDesktop' in window)).toBe(false);

  // Nothing else opens: not by another name, not from the window itself.
  const others = await page.evaluate(() => [
    window.open('about:blank', 'another'),
    window.open('about:blank'),
  ]);
  expect(others).toEqual([null, null]);
  expect(
    await there.evaluate(
      () => window.open('about:blank', 'toollyst-second-screen-2') === null,
    ),
  ).toBe(true);
  expect(app.windows()).toHaveLength(2);

  // Closed from the menu, and there again.
  const closed = there.waitForEvent('close');
  await clickMenu(app, 'View', 'The photo in a second window');
  await closed;
  const again = app.waitForEvent('window');
  await clickMenu(app, 'View', 'The photo in a second window');
  await again;
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows())
      if (!window.getTitle().startsWith('sea.png')) window.destroy();
  });
  await expect
    .poll(() =>
      app
        .evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
        .catch(() => 0),
    )
    .toBe(0);
});
