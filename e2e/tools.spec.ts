import { expect, openWithPicker, photo, test, ui } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('a tool renders in the worker and its form updates the output', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel, settingsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();

  await expect(stepsPanel.getByRole('listitem')).toHaveCount(3);
  await expect(stepsPanel).toContainText('Resize Image');
  await expect(settingsPanel).toContainText('Resize Image settings');

  // Default is 50%.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('160×100');

  const scale = settingsPanel.getByRole('spinbutton');
  await stepsPanel.getByRole('button', { name: /Resize Image/ }).click();
  await settingsPanel.getByRole('spinbutton').first().fill('25');
  await expect(scale.first()).toHaveValue('25');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('80×50');
});

test('fields show and hide with the options they depend on', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await expect(settingsPanel.getByText('Scale', { exact: true })).toBeVisible();
  await settingsPanel
    .getByRole('combobox', { name: 'Resize by' })
    .selectOption('Exact size');
  await expect(settingsPanel.getByText('Scale', { exact: true })).toBeHidden();
  await expect(settingsPanel.getByText('Fill', { exact: true })).toBeVisible();
});

test('crop shows a frame on the canvas that moves with the keyboard', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Crop Image' }).click();
  await settingsPanel
    .getByRole('combobox', { name: 'Aspect ratio' })
    .selectOption('1:1');

  const frame = canvas.getByRole('button', { name: /Crop Image frame/ });
  await expect(frame).toBeVisible();
  await frame.focus();
  await page.keyboard.press('ArrowLeft');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('200×200');
});

test('undo removes an added tool and redo brings it back', async ({ page }) => {
  const { toolsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  await toolsPanel.getByRole('button', { name: 'Rotate & Flip' }).click();
  await expect(stepsPanel).toContainText('Rotate & Flip');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel).not.toContainText('Rotate & Flip');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(stepsPanel).toContainText('Rotate & Flip');
});

test('lab mode lists engine layers and every layer prop', async ({ page }) => {
  const { toolsPanel, settingsPanel } = ui(page);
  await page.goto('/?lab');
  await expect(toolsPanel).toContainText('Engine layers · lab');
  await openWithPicker(page, [photo()]);
  await toolsPanel
    .getByRole('button', { name: 'Adjust Light & Color' })
    .click();
  await expect(
    settingsPanel.getByRole('region', { name: 'Layers (lab)' }),
  ).toContainText('Blend mode');
  await page.goto('/?lab=0');
  await expect(toolsPanel).not.toContainText('Engine layers · lab');
});

test('region tools show a frame only when working on part of the photo', async ({
  page,
}) => {
  const { toolsPanel, settingsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Blur Image' }).click();
  const frame = canvas.getByRole('button', { name: /Blur Image frame/ });
  await expect(frame).toBeHidden();
  await settingsPanel
    .getByRole('button', { name: 'Inside', exact: true })
    .click();
  await expect(frame).toBeVisible();
});

test('text tools write what is typed into the form', async ({ page }) => {
  const { toolsPanel, settingsPanel, stepsPanel } = ui(page);
  await openWithPicker(page, [photo()]);
  await toolsPanel.getByRole('button', { name: 'Meme Generator' }).click();
  const top = settingsPanel.getByRole('textbox', { name: 'Top text' });
  await top.fill('When the build passes');
  await expect(stepsPanel).toContainText('When the build passes');
});

test('unlisted variants stay out of the tool list but keep their page', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  await expect(
    toolsPanel.getByRole('button', { name: 'Convert Image' }),
  ).toBeVisible();
  await expect(
    toolsPanel.getByRole('button', { name: 'PNG to JPG' }),
  ).toHaveCount(0);
  const response = await page.goto('/tools/png-to-jpg');
  expect(response?.status()).toBe(200);
});
