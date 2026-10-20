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
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/,
  );
  await expectNoHorizontalOverflow(page);

  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page).toHaveURL(/\/$/);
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
