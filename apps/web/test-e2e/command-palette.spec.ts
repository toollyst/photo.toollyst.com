import {
  expect,
  openWithPicker,
  outputSettings,
  photo,
  test,
  ui,
} from './fixtures';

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

test('starred tools and presets come first, once each', async ({ page }) => {
  const { toolsPanel } = ui(page);
  const star = async (name: string) => {
    // The star shows once its row is hovered.
    const row = toolsPanel.getByRole('listitem').filter({ hasText: name });
    await row.hover();
    await row.getByRole('button', { name: `Star ${name}` }).click();
  };
  await star('Resize Image');
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  await star('Email Friendly');

  await page.keyboard.press('ControlOrMeta+k');
  const options = page.getByRole('option');
  await expect(options.nth(0)).toHaveText('Resize Image');
  await expect(options.nth(1)).toHaveText('Email Friendly');
  await expect(page.getByRole('dialog')).toContainText('Starred');
  // Not listed again under Tools or Recipes.
  await expect(options.filter({ hasText: /^Resize Image$/ })).toHaveCount(1);
  await expect(options.filter({ hasText: /^Email Friendly$/ })).toHaveCount(1);
  // Typing "starred" ranks them first.
  await page.keyboard.type('starred');
  await expect(options.nth(0)).toHaveText('Resize Image');
  await expect(options.nth(1)).toHaveText('Email Friendly');
  await page.keyboard.press('Escape');

  // A starred tool runs like any other.
  await openWithPicker(page, [photo()]);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Add Resize Image' }).click();
  await expect(await outputSettings(page)).toContainText('Resize Image');
});
