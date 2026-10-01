import { expect, test } from './fixtures';

/* The desktop app is the full editor: Pro only, Quick is the web's. */

test('the app opens in Pro from the first paint, with no Quick to switch to', async ({
  launch,
}) => {
  const { page } = await launch({ firstRun: true });
  expect(
    await page.evaluate(() =>
      document.documentElement.getAttribute('data-app-view'),
    ),
  ).toBe('pro');
  await expect(
    page.getByRole('region', { name: 'Layers', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quick' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'View' })).toHaveCount(0);
  // A first run starts the tour, as on the web's Pro.
  await expect(page.locator('.driver-popover')).toBeVisible();
});
