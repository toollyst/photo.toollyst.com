import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  stubCutoutModel,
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

  // Grouped by where the result is used, with every preset placed in a group.
  for (const section of [/^Social media/, /^Selling and sending/, /^Looks/]) {
    await expect(
      page.getByRole('heading', { level: 2, name: section }),
    ).toBeVisible();
  }
  await expect(
    page.getByRole('heading', { name: /^More presets/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { level: 3, name: 'Feed post' }),
  ).toBeVisible();
  await expect(page.locator('article section li h3 button')).toHaveCount(
    presetCount,
  );
  // Every preset renders through the engine, one after another. Presets that
  // run a model never render here: they show an example made ahead.
  await expect(page.getByText('Rendering…')).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(page.getByText('Couldn’t render this preset')).toHaveCount(0);
  await expect(page.getByText('Runs when opened')).toHaveCount(0);
  await expect(
    page.getByRole('img', { name: /^(The sample photo|An example photo) / }),
  ).toHaveCount(presetCount + 1);
  await expect(
    page.getByRole('img', { name: /^An example photo / }),
  ).toHaveCount(3);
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
  await page.getByRole('button', { name: 'Page image', exact: true }).click();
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
    page.getByRole('heading', { name: 'Where to use each preset' }),
  ).toBeVisible();
});

test('the Samples tab closes, and Start opens it again', async ({ page }) => {
  const { tabs } = ui(page);
  const start = page.getByRole('tab', { name: 'Start' });
  const samples = page.getByRole('tab', { name: 'Samples' });
  await samples.click();
  await page.getByRole('button', { name: 'Close Samples' }).click();
  await expect(samples).toHaveCount(0);
  await expect(tabs).toHaveText(['Start']);
  await expect(start).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: 'See samples' }).click();
  await expect(samples).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('heading', { name: 'Where to use each preset' }),
  ).toBeVisible();
});

test('an example card opens its own photo, and the model runs only then', async ({
  page,
}) => {
  await stubCutoutModel(page);
  const models: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://huggingface.co/')) {
      models.push(request.url());
    }
  });
  const { stepsPanel, canvas } = ui(page);
  await page.getByRole('tab', { name: 'Samples' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: /^Backgrounds/ }),
  ).toBeVisible();
  await expect(page.getByText('Rendering…')).toHaveCount(0, {
    timeout: 30_000,
  });
  expect(models).toEqual([]);

  await page
    .getByRole('button', { name: 'White background', exact: true })
    .click();
  await expect(
    page.getByRole('tab', { name: 'sample-white-background.jpg' }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(stepsPanel).toContainText('White Background');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('JPEG');
  expect(models.length).toBeGreaterThan(0);
});

test('an example that fails to load says so instead of a broken image', async ({
  page,
}) => {
  // Not an image: the browser can't decode it, like a missing file.
  await page.route(
    'https://cdn.jsdelivr.net/gh/toollyst/assets@*/**',
    (route) =>
      route.fulfill({ contentType: 'image/webp', body: 'not an image' }),
  );
  await page.getByRole('tab', { name: 'Samples' }).click();
  await expect(page.getByText('Couldn’t load this example')).toHaveCount(3);
  await expect(
    page.getByRole('img', { name: /^An example photo / }),
  ).toHaveCount(0);
  await expectNoCutText(page, 'with examples missing');
});
