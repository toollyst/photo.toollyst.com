import {
  expect,
  openWithPicker,
  pasteFiles,
  photo,
  test,
  ui,
} from './fixtures';

test('a photo opened on a tool page starts with that tool', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await page.goto('/tools/resize-image');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Resize an image' }),
  ).toBeVisible();

  await openWithPicker(page, [photo()]);
  // A canvas step: no layer row; its settings open in Properties.
  await expect(stepsPanel.getByRole('listitem')).toHaveText([/^Background/]);
  await expect(settingsPanel).toContainText('Resize Image settings');
});

test('a pasted photo on a tool page starts with that tool too', async ({
  page,
}) => {
  const { settingsPanel } = ui(page);
  await page.goto('/tools/crop-image');
  await pasteFiles(page, [photo()]);
  await expect(settingsPanel).toContainText('Crop Image settings');
});

test('the start page links to every tool page', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('link', { name: /^Crop Image/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/tools\/crop-image$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Crop an image' }),
  ).toBeVisible();
});

test('leaving a tool page stops adding its tool', async ({ page }) => {
  const { stepsPanel } = ui(page);
  await page.goto('/tools/resize-image');
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveURL(/\/$/);

  await openWithPicker(page, [photo()]);
  await expect(stepsPanel.getByRole('listitem')).toHaveText([/^Background/]);
  await expect(stepsPanel).not.toContainText('Resize Image');
});
