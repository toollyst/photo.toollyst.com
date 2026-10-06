import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  photo,
  test,
} from './fixtures';

// Korean on a phone: one view at a time, with the tabs at the bottom.

test('the Korean start page and editor fit a phone', async ({ page }) => {
  await page.goto('/ko');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    /[가-힣]/,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean start');

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '사진 선택' }).click(),
  ]);
  await chooser.setFiles([photo()]);
  await expect(
    page.getByRole('region', { name: '캔버스', exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean canvas');

  // Every bottom tab, in Korean.
  const tabs = page
    .getByRole('navigation', { name: '섹션' })
    .getByRole('button');
  const count = await tabs.count();
  expect(count).toBeGreaterThan(2);
  for (let tab = 0; tab < count; tab++) {
    await expect(tabs.nth(tab)).toContainText(/[가-힣]/);
    await tabs.nth(tab).click();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, `Korean tab ${tab}`);
  }
});

test('a Korean tool page fits a phone', async ({ page }) => {
  await page.goto('/ko/tools/compress-to-100kb');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    /[가-힣]/,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean tool page');
});
