import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

test('a replay fits a phone, the widest picture too', async ({ page }) => {
  for (const id of ['magazine-spread', 'shop-listing']) {
    await page.goto(`/samples/${id}`);
    await expect(page.getByRole('region', { name: 'Replay' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, id);
  }
  await page.goto('/');
  // The wall of every sample at the end stays inside the page.
  await page.locator('#samples').scrollIntoViewIfNeeded();
  await expect(
    page.locator('#samples').getByRole('link', { name: 'A 3D esports logo' }),
  ).toBeAttached();
  await expectNoHorizontalOverflow(page);
});
