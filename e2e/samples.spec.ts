import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the Samples tab shows every preset on the sample photo', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  // The Presets tab counts the built-in presets.
  const presetCount = Number(
    (
      await toolsPanel.getByRole('tab', { name: /^Presets/ }).innerText()
    ).replace(/\D/g, ''),
  );
  expect(presetCount).toBeGreaterThanOrEqual(8);
  const start = page.getByRole('tab', { name: 'Start' });
  const samples = page.getByRole('tab', { name: 'Samples' });
  await samples.click();
  await expect(samples).toHaveAttribute('aria-selected', 'true');
  await expect(start).toHaveAttribute('aria-selected', 'false');

  const cards = page
    .getByRole('list', { name: 'Preset samples' })
    .getByRole('listitem');
  // The original, then one card per built-in preset.
  await expect(cards).toHaveCount(presetCount + 1);
  // Every preset renders through the engine, one after another.
  await expect(page.getByText('Rendering…')).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(page.getByText('Couldn’t render this preset')).toHaveCount(0);
  await expect(cards.getByRole('img')).toHaveCount(presetCount + 1);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'on the Samples tab');

  await start.click();
  await expect(start).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('heading', { level: 1, name: /photo editor/ }),
  ).toBeVisible();
});

test('a sample opens as a photo with its preset applied', async ({ page }) => {
  const { stepsPanel, photoRows } = ui(page);
  await page.getByRole('tab', { name: 'Samples' }).click();
  await page
    .getByRole('button', { name: 'Open the sample with Web Ready' })
    .click();
  const tab = page.getByRole('tab', { name: 'sample-web-ready.jpg' });
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(photoRows).toHaveCount(1);
  await expect(stepsPanel).toContainText('Web Ready');
  await expect(stepsPanel).toContainText('Preset · 3 steps');
  await expect(stepsPanel).toContainText('WebP', { timeout: 15_000 });

  // Closing the photo's tab goes back to the samples.
  await page
    .getByRole('button', { name: 'Close sample-web-ready.jpg' })
    .click();
  await expect(page.getByRole('tab', { name: 'Samples' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.getByRole('heading', { name: 'What each preset does' }),
  ).toBeVisible();
});
