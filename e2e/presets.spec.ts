import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputSettings,
  photo,
  stubCutoutModel,
  test,
  ui,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

/** Switches the Tools window to its Recipes tab and returns the list. */
async function presetList(page: Page) {
  const { toolsPanel } = ui(page);
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  return toolsPanel.getByRole('region', { name: 'Recipes' });
}

test('a recipe goes in as one row, its canvas and export steps apart, and one undo removes it', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  const list = await presetList(page);
  await list.getByRole('button', { name: /^Instagram Post/ }).click();
  const rows = stepsPanel.getByRole('listitem');
  // The recipe's layers as one row over the photo; its canvas and export
  // steps are the Output's.
  await expect(rows).toHaveText([
    /^Instagram PostRecipe · 4 layers/,
    /^Background/,
  ]);
  const output = await outputSettings(page);
  await expect(output).toContainText('Compress Image');
  await expect(output).toContainText('Resize for Social Media');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows).toHaveText([/^Background/]);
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
  await stepsPanel.getByRole('button', { name: 'Save as recipe' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Recipe name' }).fill('My look');
  await dialog.getByRole('button', { name: 'Save recipe' }).click();
  const list = await presetList(page);
  await expect(list).toContainText('My look');

  await tabs.filter({ hasText: 'a.png' }).click();
  await list.getByRole('button', { name: /^My look/ }).click();
  await expect(stepsPanel).toContainText('My look');
  await expect(stepsPanel).toContainText('Recipe · 2 layers');
  await stepsPanel
    .getByRole('button', { name: 'Show the layers in My look' })
    .click();
  await expect(stepsPanel).toContainText('Black & White');
  await expect(await outputSettings(page)).toContainText('Rotate & Flip');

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
    await expect(canvas.locator('[aria-busy="true"]')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
  }
});

test('the Tools window opens on Tools and switches to Recipes', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  const toolsTab = toolsPanel.getByRole('tab', { name: /^Tools/ });
  const presetsTab = toolsPanel.getByRole('tab', { name: /^Recipes/ });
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

  // Its canvas and export steps are the Output's, listed in its Properties.
  const output = await outputSettings(page);
  await expect(output).toContainText('Resize Image');
  await expect(output).toContainText('Convert Image');
  await output.getByRole('button', { name: /^Convert Image/ }).click();
  await expect(
    settingsPanel.getByRole('heading', { name: /^Convert Image/ }),
  ).toBeVisible();
  // Expanded: its layers show and one can be edited.
  await stepsPanel
    .getByRole('button', { name: 'Show the layers in Web Ready' })
    .click();
  await expect(stepsPanel).toContainText('Sharpen Image');
  await stepsPanel
    .getByRole('button', { name: 'Hide the layers in Web Ready' })
    .click();
  await expect(stepsPanel).not.toContainText('Sharpen Image');

  // Removing the preset removes every step in one undoable action.
  await stepsPanel.getByRole('button', { name: /^Web Ready/ }).click();
  await settingsPanel.getByRole('button', { name: 'Remove recipe' }).click();
  await expect(stepsPanel.getByRole('listitem')).toHaveText([/^Background/]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel).toContainText('Web Ready');

  // The row itself bypasses and removes the preset too.
  const row = stepsPanel.getByRole('listitem').filter({ hasText: 'Web Ready' });
  await row.hover();
  await row.getByRole('button', { name: 'Hide Web Ready' }).click();
  await expect(row).toContainText('hidden');
  await row.getByRole('button', { name: 'Remove Web Ready' }).click();
  await expect(stepsPanel.getByRole('listitem')).toHaveText([/^Background/]);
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
  // Two plain steps, both the Output's: no recipe row is left.
  await expect(stepsPanel.getByRole('listitem')).toHaveText([/^Background/]);
  await expect(stepsPanel).not.toContainText('Email Friendly');
  const output = await outputSettings(page);
  await expect(output).toContainText('Compress to Size');
  await expect(output).toContainText('Resize Image');
});

test('a recipe goes to someone else as a link, layers and all', async ({
  page,
  context,
  browser,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { toolsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  const list = await presetList(page);
  await list.getByRole('button', { name: /^Shop Promo/ }).click();
  await stepsPanel.getByRole('button', { name: 'Save as recipe' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Recipe name' }).fill('Our promo');
  await dialog.getByRole('button', { name: 'Save recipe' }).click();
  await toolsPanel
    .getByRole('button', { name: 'Copy a link to Our promo' })
    .click();
  await expect(page.getByText('Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/#recipe=[\w-]+$/);

  // Someone else, with nothing saved, opens it.
  const other = await browser.newContext();
  await other.addInitScript(() => {
    try {
      localStorage.setItem('toollyst:view', 'pro');
    } catch {}
  });
  const them = await other.newPage();
  await them.goto(link);
  await expect(
    them.getByText('“Our promo” added to your recipes'),
  ).toBeVisible();
  await expect(them).toHaveURL(/\/$/);
  await openWithPicker(them, [photo('theirs.png', 320, 200)]);
  await expect(ui(them).stepsPanel.getByRole('listitem').first()).toContainText(
    'Our promoRecipe · 3 layers',
  );
  await other.close();
});

test('a broken recipe link says so', async ({ page }) => {
  await page.goto('/#recipe=not-a-recipe');
  await expect(page.getByText('This recipe link doesn’t work')).toBeVisible();
});
