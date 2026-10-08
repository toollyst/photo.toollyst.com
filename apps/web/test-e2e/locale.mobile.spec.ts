import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from './fixtures';

// Korean on a phone: Home and its page.

test('the Korean Home fits a phone', async ({ page }) => {
  await page.goto('/ko');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByText('무엇을 만들까요?')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    /[가-힣]/,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean Home');
});

test('a Korean tool page fits a phone', async ({ page }) => {
  await page.goto('/ko/tools/compress-to-100kb');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    /[가-힣]/,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean tool page');
});
