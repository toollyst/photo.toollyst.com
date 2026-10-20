import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';

/*
 * The studio's way to the Mac app's page, in test builds (the shipped web
 * has no studio). The page itself is test-e2e/site/home.spec.ts.
 */

test('Home’s top leads to the Mac app', async ({ page }) => {
  const { home } = ui(page);
  await page.goto('/');
  await expect(home.getByText('What are we making?')).toBeVisible();
  await home
    .getByRole('link', { name: 'Make it with AI in the Mac app' })
    .click();
  await expect(page).toHaveURL(/\/#app$/);
  await expect(
    page.getByRole('heading', {
      name: 'Your hands or your words. The same layers.',
    }),
  ).toBeAttached();
});

test('in Korean, Home’s top leads to the Korean Mac app', async ({
  page,
  request,
}) => {
  const html = await (await request.get('/ko')).text();
  expect(html).toContain('무엇을 만들까요?');
  expect(html).toContain('Mac 앱에서 AI와 만들기');

  const { home } = ui(page);
  await page.goto('/ko');
  await home.getByRole('link', { name: 'Mac 앱에서 AI와 만들기' }).click();
  await expect(page).toHaveURL(/\/ko#app$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean home');
});

test('Home’s way to the Mac app keeps an open photo open', async ({ page }) => {
  const { home, topBar } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo('kept.png')]);
  await topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await home
    .getByRole('link', { name: 'Make it with AI in the Mac app' })
    .click();
  await expect(page).toHaveURL(/\/#app$/);
  // Home again, with the photo still open behind it: Recent opens it.
  await expect(home.getByRole('button', { name: /^kept\.png/ })).toBeVisible();
});
