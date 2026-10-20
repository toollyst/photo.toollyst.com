import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

// The Korean home page on a phone.

test('a Korean page fits a phone', async ({ page }) => {
  await page.goto('/ko');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    /[가-힣]/,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean page');
});
