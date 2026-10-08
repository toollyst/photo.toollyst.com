import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  outputPixels,
  test,
  ui,
} from './fixtures';

/* A blank canvas to compose on, from Start, the Photos window or ⌘K. */

test('a preset size from Start opens a white canvas of that size', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New canvas' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New canvas' });
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'new canvas');
  await dialog.getByRole('button', { name: /^Story \/ Reels/ }).click();
  await dialog.getByRole('button', { name: 'Create 1080×1920' }).click();
  await expect(dialog).toBeHidden();
  const { photoRows } = ui(page);
  await expect(photoRows).toHaveCount(1);
  await expect(photoRows).toContainText('Canvas 1080×1920.png');
  await expect(photoRows).toContainText('1080×1920');
  const [pixel] = await outputPixels(page, [[0.5, 0.5]]);
  expect(pixel).toEqual([255, 255, 255]);
});

test('a typed size and a transparent background, from the Photos window', async ({
  page,
}) => {
  await page.goto('/');
  await ui(page)
    .photosPanel.getByRole('button', { name: 'New canvas' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'New canvas' });
  await dialog.getByLabel('Width (px)').fill('640');
  await dialog.getByLabel('Height (px)').fill('360');
  await dialog.getByRole('button', { name: 'Transparent' }).click();
  await dialog.getByRole('button', { name: 'Create 640×360' }).click();
  await expect(ui(page).photoRows).toContainText('640×360');
});

test('⌘K starts one too, and an agent can', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('blank');
  await page.getByRole('option', { name: 'New canvas…' }).click();
  await expect(page.getByRole('dialog', { name: 'New canvas' })).toBeVisible();
  await page.keyboard.press('Escape');

  const made = await callTool(page, 'new_canvas', {
    width: 1280,
    height: 720,
    background: '#ff0000',
    name: 'Thumbnail',
    pages: null,
    gap: null,
  });
  expect(made.data.photoId).toEqual(expect.any(String));
  await expect(page.getByText('Test agent started a canvas')).toBeVisible();
  await expect(ui(page).photoRows).toContainText('Thumbnail 1280×720.png');
});
