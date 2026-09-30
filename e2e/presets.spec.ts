import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  photo,
  stubCutoutModel,
  test,
  ui,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

/** Switches the Tools window to its Presets tab and returns the list. */
async function presetList(page: Page) {
  const { toolsPanel } = ui(page);
  await toolsPanel.getByRole('tab', { name: /^Presets/ }).click();
  return toolsPanel.getByRole('region', { name: 'Presets' });
}

test('a preset goes in as one row, and one undo removes it', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  const list = await presetList(page);
  await list.getByRole('button', { name: /^Instagram Post/ }).click();
  // Source, one preset row and the add row.
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(3);
  await expect(stepsPanel).toContainText('Instagram Post');
  await expect(stepsPanel).toContainText('Preset · 4 steps');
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
  const list = await presetList(page);
  await expect(list).toContainText('My look');

  await tabs.filter({ hasText: 'a.png' }).click();
  await list.getByRole('button', { name: /^My look/ }).click();
  await expect(stepsPanel).toContainText('My look');
  await expect(stepsPanel).toContainText('Preset · 2 steps');
  await stepsPanel
    .getByRole('button', { name: 'Show the steps in My look' })
    .click();
  await expect(stepsPanel).toContainText('Rotate & Flip');
  await expect(stepsPanel).toContainText('Black & White');

  await page.reload();
  await expect(await presetList(page)).toContainText('My look');
});

test('every built-in preset applies cleanly', async ({ page }) => {
  // Applies the presets one by one, so it grows with the preset list.
  test.setTimeout(90_000);
  await stubCutoutModel(page);
  const { stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  const rows = (await presetList(page)).getByRole('button', {
    name: /steps$/,
  });
  const count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(8);
  for (let i = 0; i < count; i++) {
    await rows.nth(i).click();
    await stepsPanel.getByRole('button', { name: /^Output/ }).click();
    await expect(canvas.getByText('Recalculating')).toBeHidden();
    await page.keyboard.press('ControlOrMeta+z');
  }
});

test('the Tools window opens on Tools and switches to Presets', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  const toolsTab = toolsPanel.getByRole('tab', { name: /^Tools/ });
  const presetsTab = toolsPanel.getByRole('tab', { name: /^Presets/ });
  const crop = toolsPanel.getByRole('button', { name: 'Crop Image' });
  await expect(toolsTab).toHaveAttribute('aria-selected', 'true');
  await expect(crop).toBeVisible();
  await presetsTab.click();
  await expect(presetsTab).toHaveAttribute('aria-selected', 'true');
  await expect(crop).toHaveCount(0);
  await expect(
    toolsPanel.getByRole('button', { name: /^Web Ready/ }),
  ).toBeVisible();
});

test('a preset row expands to its steps, and is removed in one action', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  const list = await presetList(page);
  await list.getByRole('button', { name: /^Web Ready/ }).click();

  // Expanded: the inner steps show and one can be edited.
  await stepsPanel
    .getByRole('button', { name: 'Show the steps in Web Ready' })
    .click();
  await expect(stepsPanel).toContainText('Resize Image');
  await expect(stepsPanel).toContainText('Convert Image');
  await stepsPanel.getByRole('button', { name: /^Convert Image/ }).click();
  await expect(settingsPanel).toContainText('Convert Image');
  await stepsPanel
    .getByRole('button', { name: 'Hide the steps in Web Ready' })
    .click();
  await expect(stepsPanel).not.toContainText('Convert Image');

  // Removing the preset removes every step in one undoable action.
  await stepsPanel.getByRole('button', { name: /^Web Ready/ }).click();
  await settingsPanel.getByRole('button', { name: 'Remove preset' }).click();
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel).toContainText('Web Ready');

  // The row itself bypasses and removes the preset too.
  const row = stepsPanel.getByRole('listitem').filter({ hasText: 'Web Ready' });
  await row.hover();
  await row.getByRole('button', { name: 'Bypass Web Ready' }).click();
  await expect(row).toContainText('bypassed');
  await row.getByRole('button', { name: 'Remove Web Ready' }).click();
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(2);
});

test('preset list rows apply on click and carry no menu', async ({ page }) => {
  const list = await presetList(page);
  await expect(list.getByRole('button', { name: /^Web Ready/ })).toBeVisible();
  await expect(list.getByRole('button', { name: /^More actions/ })).toHaveCount(
    0,
  );
});

test('ungrouping a preset leaves its steps as separate rows', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  const list = await presetList(page);
  await list.getByRole('button', { name: /^Email Friendly/ }).click();
  await settingsPanel.getByRole('button', { name: 'Ungroup steps' }).click();
  // Source, 2 steps and the add row.
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(4);
  await expect(stepsPanel).not.toContainText('Email Friendly');
});
