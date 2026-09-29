import { expect, openWithPicker, photo, test, ui } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const presetList = (page: import('@playwright/test').Page) =>
  ui(page).toolsPanel.getByRole('region', { name: 'Presets' });

test('a preset adds all its steps, and one undo removes them', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await presetList(page)
    .getByRole('button', { name: /^Instagram Post/ })
    .click();
  // Source, 4 steps and the add row.
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(6);
  await expect(stepsPanel).toContainText('Resize for Social Media');
  await expect(stepsPanel).toContainText('Compress Image');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(2);
});

test('steps saved as a preset apply to another photo and survive a reload', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel, tabs } = ui(page);
  await openWithPicker(page, [photo('a.png'), photo('b.png')]);
  await toolsPanel.getByRole('button', { name: 'Rotate & Flip' }).click();
  await toolsPanel
    .getByRole('button', { name: 'Black & White', exact: true })
    .click();
  await stepsPanel
    .getByRole('button', { name: 'Save steps as preset' })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Preset name' }).fill('My look');
  await dialog.getByRole('button', { name: 'Save preset' }).click();
  await expect(presetList(page)).toContainText('My look');

  await tabs.filter({ hasText: 'a.png' }).click();
  await presetList(page)
    .getByRole('button', { name: /^My look/ })
    .click();
  await expect(stepsPanel).toContainText('Rotate & Flip');
  await expect(stepsPanel).toContainText('Black & White');

  await page.reload();
  await expect(presetList(page)).toContainText('My look');
});

test('every built-in preset applies cleanly', async ({ page }) => {
  const { stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  const names = await presetList(page)
    .getByRole('button', { name: /steps$/ })
    .allInnerTexts();
  expect(names.length).toBeGreaterThanOrEqual(8);
  for (let i = 0; i < names.length; i++) {
    await presetList(page)
      .getByRole('button', { name: /steps$/ })
      .nth(i)
      .click();
    await stepsPanel.getByRole('button', { name: /^Output/ }).click();
    await expect(canvas.getByText('Recalculating')).toBeHidden();
    await page.keyboard.press('ControlOrMeta+z');
  }
});
