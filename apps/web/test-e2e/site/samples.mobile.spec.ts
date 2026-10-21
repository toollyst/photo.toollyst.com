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
  // Each chapter ends in a row of more samples, scrolled inside itself.
  await expect(page.getByRole('list', { name: 'More samples' })).toHaveCount(3);
  await expectNoHorizontalOverflow(page);
});
