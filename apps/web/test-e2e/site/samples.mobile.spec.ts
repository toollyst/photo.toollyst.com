import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

test('a replay fits a phone, the widest picture too', async ({ page }) => {
  for (const id of ['jazz-ticket', 'autumn-sale']) {
    await page.goto(`/samples/${id}`);
    await expect(page.getByRole('region', { name: 'Replay' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, id);
  }
  await page.goto('/');
  await expect(
    page
      .getByRole('region', { name: 'Made in the app. Watch how.' })
      .getByRole('link'),
  ).toHaveCount(6);
  await expectNoHorizontalOverflow(page);
});
