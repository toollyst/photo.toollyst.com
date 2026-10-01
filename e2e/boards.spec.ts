import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputPixels,
  solidPhoto,
  test,
  ui,
} from './fixtures';

const PHOTO: [number, number, number] = [220, 120, 60];
const FILL: [number, number, number] = [29, 78, 216];

/** Picks from the Layers window's Add layer menu, e.g. `Fill`, `Color`. */
async function addLayer(page: Page, ...path: string[]) {
  await ui(page).stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  for (const name of path) {
    await page.getByRole('menuitem', { name, exact: true }).click();
  }
  await expect(page.getByRole('menu')).toHaveCount(0);
}

async function middle(page: Page) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  const [pixel] = await outputPixels(page, [[0.5, 0.5]]);
  return pixel;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('photo.png', 320, 200, PHOTO)]);
});

test('a layer holds what is added while it is selected', async ({ page }) => {
  const { stepsPanel } = ui(page);
  await addLayer(page, 'Empty layer');
  const rows = stepsPanel.getByRole('listitem');
  await expect(rows.first()).toContainText('Layer 1');
  await expect(rows.first()).toContainText('Empty layer');

  await addLayer(page, 'Text');
  await addLayer(page, 'Shape', 'Ellipse');
  // On the layer, newest on top, the layer's own row first.
  await expect(rows).toHaveText([
    /^Layer 1Layer · 2 items/,
    /^ShapeEllipse/,
    /^Text“Your text”/,
    /^Background/,
  ]);

  // Its name is changed in its settings.
  await stepsPanel.getByRole('button', { name: /^Layer 1/ }).click();
  const name = ui(page).settingsPanel.getByRole('textbox', { name: 'Name' });
  await expect(name).toHaveValue('Layer 1');
  await name.fill('Badge');
  await expect(rows.first()).toContainText('Badge');
  await name.blur();
  await stepsPanel.getByRole('button', { name: /^Shape/ }).click();

  // One undo takes back the last thing; the layer stays.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows.first()).toContainText('Layer 1');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows.first()).toContainText('Layer · 1 item');
});

test('text added with no layer selected gets a layer of its own', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  await addLayer(page, 'Text');
  await expect(stepsPanel.getByRole('listitem')).toHaveText([
    /^TextLayer · 1 item/,
    /^Text“Your text”/,
    /^Background/,
  ]);
});

test('a layer blends all it holds at its opacity, and hides as one', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  expect(await middle(page)).toEqual(FILL);

  // The layer row selects the layer: its settings are the whole layer's.
  await stepsPanel.getByRole('button', { name: /^Color fill\s*Layer/ }).click();
  const opacity = settingsPanel.getByRole('spinbutton', {
    name: 'Opacity',
    exact: true,
  });
  await opacity.fill('50');
  await opacity.press('Enter');
  const half = await middle(page);
  half.forEach((value, i) => {
    expect(Math.abs(value - (PHOTO[i] + FILL[i]) / 2)).toBeLessThan(3);
  });

  const row = stepsPanel
    .getByRole('listitem')
    .filter({ hasText: /^Color fillLayer/ });
  await row.hover();
  await row.getByRole('button', { name: 'Hide Color fill' }).click();
  expect(await middle(page)).toEqual(PHOTO);
});

test('an effect on a layer changes only what is on it', async ({ page }) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Empty layer');
  await addLayer(page, 'Adjustment', 'Brightness & color');
  await expect(stepsPanel.getByRole('listitem').first()).toContainText(
    'Layer · 1 item',
  );
  const brightness = settingsPanel.getByRole('spinbutton', {
    name: 'Brightness',
    exact: true,
  });
  await brightness.fill('-100');
  await brightness.press('Enter');
  // Nothing is on the layer, so the photo under it stays as it was.
  expect(await middle(page)).toEqual(PHOTO);

  // The same adjustment on its own changes everything under it.
  await stepsPanel.getByRole('button', { name: /^Background/ }).click();
  await addLayer(page, 'Adjustment', 'Brightness & color');
  await brightness.fill('-100');
  await brightness.press('Enter');
  const darker = await middle(page);
  expect(darker[0]).toBeLessThan(PHOTO[0] - 40);
});

test('ready-made layers go on as one layer, each thing on it editable', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel } = ui(page);
  await toolsPanel.getByRole('tab', { name: /^Elements/ }).click();
  const readyMade = toolsPanel.getByRole('region', { name: 'Ready-made' });
  const names = await readyMade.getByRole('button').allInnerTexts();
  expect(names.length).toBeGreaterThanOrEqual(10);
  const rows = stepsPanel.getByRole('listitem');
  for (const name of names) {
    await readyMade.getByRole('button', { name, exact: true }).click();
    await expect(rows.first()).toContainText(name);
    await expect(rows.first()).toContainText(/Layer · \d+ items?/);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(rows).toHaveText([/^Background/]);
  }

  // A sale badge: a circle and its text, on a layer of their own.
  await readyMade.getByRole('button', { name: 'Sale badge' }).click();
  await expect(rows).toHaveText([
    /^Sale badgeLayer · 2 items/,
    /^Text“SALE/,
    /^ShapeEllipse/,
    /^Background/,
  ]);
});

test('ready-made layers are in the Add layer menu and in ⌘K', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  await addLayer(page, 'Ready-made', 'Price tag');
  await expect(stepsPanel.getByRole('listitem').first()).toContainText(
    'Price tag',
  );
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('lower third');
  await page.keyboard.press('Enter');
  await expect(stepsPanel.getByRole('listitem').first()).toContainText(
    'Lower third',
  );
});

test('a recipe can hold layers, and saved again it keeps them', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel, settingsPanel } = ui(page);
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  await toolsPanel
    .getByRole('region', { name: 'Recipes' })
    .getByRole('button', { name: /^Shop Promo/ })
    .click();
  const rows = stepsPanel.getByRole('listitem');
  await expect(rows.first()).toContainText('Shop PromoRecipe · 3 layers');
  await stepsPanel
    .getByRole('button', { name: 'Show the layers in Shop Promo' })
    .click();
  // Its layers, newest on top, each with what is on it.
  await expect(rows).toHaveText([
    /^Shop PromoRecipe · 3 layers/,
    /^Sale badgeLayer · 2 items/,
    /^Text“SALE/,
    /^ShapeEllipse/,
    /^Price tagLayer · 1 item/,
    /^Text“\$29”/,
    /^Footer bandLayer · 2 items/,
    /^Text“yourshop.com”/,
    /^ShapeRectangle/,
    /^Background/,
  ]);

  // Hiding the recipe hides every layer in it.
  const recipeRow = rows.filter({ hasText: /^Shop Promo/ });
  await recipeRow.hover();
  await recipeRow.getByRole('button', { name: 'Hide Shop Promo' }).click();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  expect(await middle(page)).toEqual(PHOTO);
  await recipeRow.getByRole('button', { name: 'Show Shop Promo' }).click();

  // Saved as a recipe, the layers stay layers on the next photo.
  await stepsPanel.getByRole('button', { name: 'Save as recipe' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Recipe name' }).fill('My promo');
  await dialog.getByRole('button', { name: 'Save recipe' }).click();
  await openWithPicker(
    page,
    [solidPhoto('second.png', 320, 200, PHOTO)],
    ui(page).photosPanel.getByRole('button', { name: 'Open photo' }),
  );
  await toolsPanel
    .getByRole('region', { name: 'Recipes' })
    .getByRole('button', { name: /^My promo/ })
    .click();
  await expect(rows.first()).toContainText('My promoRecipe · 3 layers');
  await expect(settingsPanel).toBeVisible();
});

test('after an undo, a row shows its picture as it was, not the undone one', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  const row = stepsPanel.getByRole('button', { name: /^Color fill #/ });
  /** The middle of the row's thumbnail. */
  const thumb = async () => {
    await expect(
      page
        .getByRole('region', { name: 'Canvas', exact: true })
        .locator('[aria-busy="true"]'),
    ).toHaveCount(0, { timeout: 20_000 });
    return row.locator('img').evaluate(async (img: HTMLImageElement) => {
      const bitmap = await createImageBitmap(
        await (await fetch(img.src)).blob(),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const x = Math.floor(bitmap.width / 2);
      const y = Math.floor(bitmap.height / 2);
      return [...context.getImageData(x, y, 1, 1).data.slice(0, 3)];
    });
  };
  await expect.poll(thumb).toEqual(FILL);
  const color = settingsPanel
    .getByRole('textbox', { name: 'Color', exact: true })
    .first();
  await color.fill('#00ff00');
  await color.press('Enter');
  await expect.poll(thumb).toEqual([0, 255, 0]);
  // Out of the box, as a person would (a click elsewhere), then ⌘Z.
  await stepsPanel.getByRole('heading', { name: 'Layers' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(color).toHaveValue('#1d4ed8');
  await expect.poll(thumb).toEqual(FILL);
});
