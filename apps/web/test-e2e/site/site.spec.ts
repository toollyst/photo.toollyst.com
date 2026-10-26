import { expect, expectNoHorizontalOverflow, test } from '../fixtures';

test('an unknown URL shows a branded 404 that leads back home', async ({
  page,
  consoleErrors,
}) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  // The browser logs the 404 document itself; nothing else may fail.
  consoleErrors.splice(
    0,
    consoleErrors.length,
    ...consoleErrors.filter((error) => !error.includes('404')),
  );

  await expect(
    page.getByRole('heading', { level: 1, name: 'This page doesn’t exist' }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/Page not found/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  // The same document holds the Korean page, hidden (RT-69).
  await expect(page.getByText('없는 페이지입니다')).toBeHidden();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/,
  );
  await expectNoHorizontalOverflow(page);

  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('an unknown Korean URL shows the 404 in Korean from the first paint', async ({
  page,
  consoleErrors,
}) => {
  const korean = async () => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    await expect(
      page.getByRole('heading', { level: 1, name: '없는 페이지입니다' }),
    ).toBeVisible();
    await expect(page.getByText('This page doesn’t exist')).toBeHidden();
    // The bar is Korean too, and leads to the Korean pages.
    await expect(
      page.getByRole('link', { name: 'Toollyst Photo' }),
    ).toHaveAttribute('href', '/ko');
    await expect(
      page.getByRole('link', { name: '홈으로 가기' }),
    ).toHaveAttribute('href', '/ko');
  };

  // Before hydration: no script of the app runs, only the document's own.
  await page.route('**/_next/static/**/*.js', (route) => route.abort());
  const response = await page.goto('/ko/does-not-exist');
  expect(response?.status()).toBe(404);
  await korean();

  // After: the same page, and the tab's title in Korean.
  await page.unrouteAll();
  await page.goto('/ko/does-not-exist');
  await expect(page).toHaveTitle('페이지를 찾을 수 없음');
  await korean();
  await expectNoHorizontalOverflow(page);
  // The browser logs the 404 document and the scripts held back above.
  consoleErrors.splice(
    0,
    consoleErrors.length,
    ...consoleErrors.filter(
      (error) => !error.includes('404') && !error.includes('Failed to load'),
    ),
  );

  await page.getByRole('link', { name: '홈으로 가기' }).click();
  await expect(page).toHaveURL(/\/ko$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
});

test('every page carries the brand icons and the web manifest', async ({
  page,
  request,
}) => {
  await page.goto('/');
  for (const selector of [
    'link[rel="icon"][type="image/svg+xml"]',
    'link[rel="apple-touch-icon"]',
    'link[rel="manifest"]',
  ]) {
    const href = await page.locator(selector).first().getAttribute('href');
    expect(href, selector).toBeTruthy();
    expect((await request.get(href as string)).ok(), selector).toBe(true);
  }

  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.name).toBe('Toollyst Photo');
  expect(manifest.icons.length).toBeGreaterThan(0);
  // The web has no editor: installed, it opens no files ("Open with" is the desktop app's).
  expect(manifest.file_handlers).toBeUndefined();
});

test('the home page title names what people search for', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Free photo editor app for Mac and Windows/);
});
