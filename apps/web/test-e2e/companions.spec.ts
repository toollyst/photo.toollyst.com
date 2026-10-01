import type { Page } from '@playwright/test';

import { expect, openWithPicker, photo, test, ui } from './fixtures';

/** The date stamp tools start with, as `todayStamp()` writes it. */
function todayStamp() {
  const now = new Date();
  return `'${String(now.getFullYear()).slice(2)} ${now.getMonth() + 1} ${now.getDate()}`;
}

const textRow = (page: Page) =>
  ui(page).stepsPanel.getByRole('button', { name: /^Text “/ });

test('an effect tool brings its date as a text layer of its own', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel, settingsPanel, canvas } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo('party.png', 400, 300)]);
  await toolsPanel
    .getByRole('button', { name: 'Disposable Camera Effect', exact: true })
    .click();

  // One group, open, with the effect and the date in it.
  await expect(stepsPanel).toContainText('Tool · 2 layers');
  await expect(
    stepsPanel.getByRole('button', { name: /Disposable · grain 45%/ }),
  ).toBeVisible();
  await expect(textRow(page)).toContainText(todayStamp());
  // The effect's settings are only the effect.
  await expect(
    settingsPanel.getByRole('heading', {
      name: 'Disposable Camera Effect settings',
    }),
  ).toBeVisible();
  await expect(
    settingsPanel.getByRole('textbox', { name: 'Date stamp' }),
  ).toHaveCount(0);

  // The date is a text layer: its box is on the canvas, where it is drawn.
  await textRow(page).click();
  await expect(
    settingsPanel.getByRole('heading', { name: 'Text layer settings' }),
  ).toBeVisible();
  await expect(
    settingsPanel.getByRole('textbox', { name: 'Text', exact: true }),
  ).toHaveValue(todayStamp());
  const box = canvas.getByRole('button', { name: /^Text box/ });
  await expect(box).toBeVisible();
  const at = await box.boundingBox();
  if (!at) throw new Error('no box');
  // The picture's canvas, once it is on screen.
  const picture = canvas.locator('canvas[role="img"]').first();
  // Measured once on screen: a new picture can take the old one's place.
  await expect.poll(async () => !!(await picture.boundingBox())).toBe(true);
  const stage = await picture.boundingBox();
  if (!stage) throw new Error('no stage');
  // Bottom right, as the camera prints it.
  expect(at.x + at.width / 2).toBeGreaterThan(stage.x + stage.width * 0.6);
  expect(at.y + at.height / 2).toBeGreaterThan(stage.y + stage.height * 0.7);

  // Picked on the output too: clicking the date selects its layer.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(
    settingsPanel.getByRole('heading', { name: 'Text layer settings' }),
  ).toBeVisible();

  // Color and place are the layer's own settings.
  await settingsPanel
    .getByRole('textbox', { name: 'Color hex' })
    .fill('00ff66');
  await settingsPanel
    .getByRole('combobox', { name: 'Position' })
    .selectOption('Top left');
  await expect
    .poll(async () => (await box.boundingBox())?.y ?? 0)
    .toBeLessThan(stage.y + stage.height * 0.3);
});

test('one undo takes the tool and its text layer off together', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo('tape.png', 400, 300)]);
  await toolsPanel
    .getByRole('button', { name: 'VHS Effect', exact: true })
    .click();
  await expect(textRow(page)).toContainText('PLAY ▶');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel).not.toContainText('Tool · 2 layers');
  await expect(textRow(page)).toHaveCount(0);
});

test('a recipe with such a tool gets its text layer too', async ({ page }) => {
  const { toolsPanel, stepsPanel } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo('digicam.png', 400, 300)]);
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  await toolsPanel
    .getByRole('region', { name: 'Recipes' })
    .getByRole('button', { name: /^Y2K Story/ })
    .click();
  // The recipe row, opened, lists the date's text layer.
  await stepsPanel
    .getByRole('button', { name: /^Show the layers in Y2K Story/ })
    .click();
  await expect(textRow(page)).toContainText(todayStamp());
});

test.describe('in Quick', () => {
  test.use({ view: 'quick' });

  test('a tool page shows the tool and its date together', async ({ page }) => {
    await page.goto('/tools/y2k-digicam');
    await openWithPicker(page, [photo('digicam.png', 400, 300)]);
    const panel = page.getByRole('complementary', { name: 'Adjust' });
    await expect(
      panel.getByRole('textbox', { name: 'Date stamp' }),
    ).toHaveValue(todayStamp());
    await expect(
      panel.getByRole('spinbutton', { name: 'Sensor noise' }),
    ).toBeVisible();
    await expect(panel.getByText('2 layers', { exact: true })).toBeVisible();
  });
});
