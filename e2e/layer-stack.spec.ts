import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputPixels,
  solidPhoto,
  test,
  ui,
} from './fixtures';

/** Everything in Layers is a layer; canvas and export belong to the Output. */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const addTool = async (page: Page, name: string) => {
  const { toolsPanel } = ui(page);
  await toolsPanel
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .first()
    .click();
};

test('a tool goes on the selected tool layer, and that layer changes everything below', async ({
  page,
  isMobile,
}) => {
  test.skip(
    isMobile,
    'the Layers and Tools windows share one screen on phones',
  );
  const { stepsPanel } = ui(page);
  await openWithPicker(page, [solidPhoto('red.png', 80, 60, [200, 40, 40])]);
  const rows = stepsPanel.getByRole('listitem');

  // Nothing selected: the tool is a layer of its own, over the photo.
  await addTool(page, 'Black & White');
  await expect(rows).toHaveText([/^Black & White/, /^Background/]);

  // It is selected: the next tool goes on it, and both are one layer.
  await addTool(page, 'Tone Curve');
  await expect(rows).toHaveText([
    /^Black & White.*Layer · 2 tools/,
    /^Tone Curve/,
    /^Black & White/,
    /^Background/,
  ]);

  // A layer of tools starts as the picture below: the photo turns gray.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect
    .poll(async () => {
      const [[r, g, b]] = await outputPixels(page, [[0.5, 0.5]]);
      return Math.max(r, g, b) - Math.min(r, g, b);
    })
    .toBeLessThan(6);

  // Undo takes the second tool off and the layer goes back to one tool.
  await ui(page).settingsPanel.getByRole('heading', { name: 'Output' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows).toHaveText([/^Black & White/, /^Background/]);
});

test('canvas and export settings are the Output’s, not layers', async ({
  page,
  isMobile,
}) => {
  test.skip(
    isMobile,
    'the Layers and Properties windows share one screen on phones',
  );
  const { stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [solidPhoto('blue.png', 80, 60, [40, 40, 200])]);
  const rows = stepsPanel.getByRole('listitem');

  await addTool(page, 'Crop Image');
  await addTool(page, 'Compress Image');
  // No rows for them in Layers; the Output is lit while one is chosen.
  await expect(rows).toHaveText([/^Background/]);
  await expect(stepsPanel.getByText('Canvas', { exact: true })).toHaveCount(0);

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const canvas = settingsPanel.getByRole('region', { name: 'Canvas settings' });
  const exported = settingsPanel.getByRole('region', {
    name: 'Export settings',
  });
  await expect(
    canvas.getByRole('button', { name: /^Crop Image/ }),
  ).toBeVisible();
  await expect(
    exported.getByRole('button', { name: /^Compress Image/ }),
  ).toBeVisible();

  // Pick one to edit it, and come back to the Output.
  await canvas.getByRole('button', { name: /^Crop Image/ }).click();
  await expect(
    settingsPanel.getByRole('heading', { name: /^Crop Image/ }),
  ).toBeVisible();
  await settingsPanel.getByRole('button', { name: 'Back to Output' }).click();
  await expect(
    settingsPanel.getByRole('heading', { name: 'Output' }),
  ).toBeVisible();

  // Removing it there takes it off the photo.
  await canvas.getByRole('listitem').hover();
  await canvas.getByRole('button', { name: 'Remove Crop Image' }).click();
  await expect(canvas.getByText(/from Tools show here/)).toBeVisible();
});
