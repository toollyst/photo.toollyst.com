import type { Locator } from '@playwright/test';

import { expect, openWithPicker, photo, test, ui } from './fixtures';

/** Whether the red and blue levels in a histogram are drawn the same. */
const sameRedAndBlue = async (histogram: Locator) => {
  const red = await histogram.locator('[data-channel="red"]').getAttribute('d');
  const blue = await histogram
    .locator('[data-channel="blue"]')
    .getAttribute('d');
  return red !== null && red === blue;
};

test('the settings show the levels of the selected step', async ({ page }) => {
  await page.goto('/');
  const { toolsPanel, stepsPanel, settingsPanel } = ui(page);
  // Orange with a white stripe: red and blue levels differ.
  await openWithPicker(page, [photo('orange.png', 320, 200)]);
  const histogram = settingsPanel.getByRole('img', { name: 'Histogram' });
  await expect(histogram.locator('[data-channel="red"]')).toHaveCount(1);
  expect(await sameRedAndBlue(histogram)).toBe(false);

  const box = await histogram.boundingBox();
  await toolsPanel
    .getByRole('button', { name: 'Black & White', exact: true })
    .click();
  // Gray pixels have equal channels.
  await expect.poll(() => sameRedAndBlue(histogram)).toBe(true);
  expect(await histogram.boundingBox()).toEqual(box);

  await stepsPanel.getByRole('button', { name: /^Background/ }).click();
  await expect.poll(() => sameRedAndBlue(histogram)).toBe(false);
});
