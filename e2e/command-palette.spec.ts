import { expect, openWithPicker, photo, test, ui } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('⌘K opens and Escape closes the palette', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  const input = page.getByPlaceholder('Search tools and commands');
  await expect(input.last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page
    .getByRole('banner')
    .getByRole('button', { name: /Search tools and commands/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('commands filter by typing and run with Enter', async ({ page }) => {
  const { toolsPanel } = ui(page);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('hide tools');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(toolsPanel).toBeHidden();
});

test('theme commands switch the theme', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Dark', exact: true }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Light', exact: true }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('photo commands appear once a photo is open', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await expect(
    page.getByRole('option', { name: 'Download output' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openWithPicker(page, [photo()]);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(
    page.getByRole('option', { name: 'Download output' }),
  ).toBeVisible();
  await page.getByRole('option', { name: 'Go to Start' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
