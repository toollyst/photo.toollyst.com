import type { Page } from '@playwright/test';

import { expect, openWithPicker, solidPhoto, test, ui } from './fixtures';

/** Picks from the Layers window's Add layer menu, e.g. `Shape`, `Ellipse`. */
async function addLayer(page: Page, ...path: string[]) {
  await ui(page).stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  for (const name of path) {
    await page.getByRole('menuitem', { name, exact: true }).click();
  }
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Leaves the keyboard to the page, as after a click on the canvas. */
const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('photo.png', 400, 300, [90, 90, 90])]);
});

test('rulers show by default, and ⌘R hides and shows them', async ({
  page,
}) => {
  const { canvas } = ui(page);
  const toggle = canvas.getByRole('button', { name: /rulers$/ });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await blur(page);
  await page.keyboard.press('ControlOrMeta+r');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await openWithPicker(page, [solidPhoto('again.png', 200, 150, [90, 90, 90])]);
  await expect(
    ui(page).canvas.getByRole('button', { name: /rulers$/ }),
  ).toHaveAttribute('aria-pressed', 'false');
});

test('Photoshop layer keys: duplicate, group, ungroup, order, select, delete', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('listitem');
  await addLayer(page, 'Text');
  await blur(page);

  // ⌘J copies the selected text on its layer.
  await page.keyboard.press('ControlOrMeta+j');
  await expect(rows).toHaveText([
    /^TextLayer · 2 items/,
    /^Text“Your text”/,
    /^Text“Your text”/,
    /^Source/,
  ]);

  // ⇧⌘G takes the layer apart: its things stay, standing alone.
  await page.keyboard.press('ControlOrMeta+Shift+g');
  await expect(rows).toHaveText([
    /^Text“Your text”/,
    /^Text“Your text”/,
    /^Source/,
  ]);

  // ⌘G puts the selected one on a layer of its own again.
  await page.keyboard.press('ControlOrMeta+g');
  await expect(rows.first()).toContainText('Layer · 1 item');

  // ⌥[ selects the one below; ⌘] moves it up the stack.
  await page.keyboard.press('Alt+[');
  await expect(rows.filter({ hasText: /^Text“/ }).last()).toHaveAttribute(
    'aria-current',
    'true',
  );
  await page.keyboard.press('ControlOrMeta+]');
  await expect(rows.first()).toHaveText(/^Text“Your text”/);

  // Delete removes the selected one; ⌘Z brings it back.
  await page.keyboard.press('Delete');
  await expect(rows).toHaveText([
    /^Layer 1Layer · 1 item/,
    /^Text“/,
    /^Source/,
  ]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows).toHaveCount(4);
});

test('arrow keys nudge the selected box a pixel, Shift ten', async ({
  page,
}) => {
  const { settingsPanel } = ui(page);
  await addLayer(page, 'Shape', 'Rectangle');
  const left = settingsPanel.getByRole('spinbutton', {
    name: 'Placement left',
  });
  await expect(left).toHaveValue('30');
  await blur(page);
  await page.keyboard.press('Shift+ArrowRight');
  // 10 of 400 pixels: 2.5%.
  await expect(left).toHaveValue('32.5');
  await page.keyboard.press('ArrowLeft');
  await expect(left).toHaveValue('32.3');
});

test('a press on a thing selects it and drags it in one go', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel, canvas } = ui(page);
  await addLayer(page, 'Shape', 'Rectangle');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const picker = await page.getByTestId('canvas-picker').boundingBox();
  if (!picker) throw new Error('nothing to pick');
  // The rectangle spans 30–70%: press inside it and drag right 10%.
  const x = picker.x + picker.width * 0.5;
  const y = picker.y + picker.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + picker.width * 0.1, y, { steps: 8 });
  await page.mouse.up();
  await expect(
    stepsPanel.getByRole('listitem').filter({ hasText: /^ShapeRectangle/ }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Placement left' }),
  ).toHaveValue('40');

  // A click off it lets go: the box goes away.
  await expect(canvas.getByRole('button', { name: /box\./ })).toBeVisible();
  await page.mouse.click(picker.x + 5, picker.y + 5);
  await expect(canvas.getByRole('button', { name: /box\./ })).toHaveCount(0);
});

test('⌘K lists the layer actions with their keys', async ({ page }) => {
  const { stepsPanel } = ui(page);
  await addLayer(page, 'Text');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('duplicate');
  const option = page.getByRole('option', { name: /^Duplicate/ });
  await expect(option).toContainText('⌘J');
  await page.keyboard.press('Enter');
  await expect(stepsPanel.getByRole('listitem').first()).toContainText(
    'Layer · 2 items',
  );
});

test('⌘-click picks several, and ⌘G puts them on one layer', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('listitem');
  await addLayer(page, 'Adjustment', 'Brightness & color');
  await addLayer(page, 'Adjustment', 'Curves');
  await expect(rows).toHaveText([/^Curves/, /^Brightness & color/, /^Source/]);

  await stepsPanel.getByRole('button', { name: /^Curves/ }).click();
  await stepsPanel
    .getByRole('button', { name: /^Brightness & color/ })
    .click({ modifiers: ['ControlOrMeta'] });
  await expect(
    stepsPanel.getByRole('button', { name: /^Brightness & color/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ControlOrMeta+g');
  await expect(rows).toHaveText([
    /^Layer 1Layer · 2 items/,
    /^Curves/,
    /^Brightness & color/,
    /^Source/,
  ]);
  // One undo takes them off the layer again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows).toHaveText([/^Curves/, /^Brightness & color/, /^Source/]);
});

test('? lists the keyboard shortcuts, and ⌘K opens the same list', async ({
  page,
}) => {
  await blur(page);
  await page.keyboard.press('?');
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Group on a layer / ungroup');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('shortcuts');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
});
