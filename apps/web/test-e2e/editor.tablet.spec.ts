import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';

/*
 * The editor on a tablet held upright (designs 4xx-T): the desktop's
 * layout for a finger. The layers on the left, the dock in the middle, the
 * bar beside the selection; no hand tool and no zoom bar (two fingers move
 * the view), taller tiles.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 800)]);
});

test('the editor keeps the desktop’s layout, for a finger', async ({
  page,
}) => {
  const { dock, topBar, layers, editor } = ui(page);
  await expect(topBar.getByRole('heading', { level: 1 })).toHaveText(
    'photo.png',
  );
  await expect(dock.getByRole('button', { name: 'Hand tool' })).toBeHidden();
  await expect(editor.getByRole('toolbar', { name: 'Zoom' })).toBeHidden();
  // Tiles a finger can hit: 44 px tall.
  const select = await dock
    .getByRole('button', { name: 'Select' })
    .boundingBox();
  expect(select?.height).toBeGreaterThanOrEqual(44);
  // The layers stand on the left, as on the desktop.
  const stack = await layers.boundingBox();
  const under = await dock.boundingBox();
  expect(stack && under && stack.y + stack.height < under.y).toBe(true);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the editor on a tablet');
});

test('the bar floats beside the selection, and the popovers fit', async ({
  page,
}) => {
  const { dock, selectionBar } = ui(page);
  await dock.getByRole('button', { name: 'Text' }).click();
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  await expect(
    selectionBar.getByRole('textbox', { name: 'Text' }),
  ).toBeVisible();
  for (const name of ['Looks', 'Adjust', 'Crop']) {
    await dock.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('dialog', { name })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, `${name} on a tablet`);
    await dock.getByRole('button', { name, exact: true }).click();
  }
});
