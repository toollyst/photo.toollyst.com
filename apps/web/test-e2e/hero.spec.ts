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
 * The web points to the Mac app, where the AI edits with you: Home's top
 * (the orb, the question and "Make it with AI in the Mac app"), the site's
 * own link, and the app's page.
 */

test('Home’s top leads to the Mac app', async ({ page }) => {
  const { home } = ui(page);
  await page.goto('/');
  await expect(home.getByText('What are we making?')).toBeVisible();
  await home
    .getByRole('link', { name: 'Make it with AI in the Mac app' })
    .click();
  await expect(page).toHaveURL(/\/desktop$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Free photo editor app for Mac',
    }),
  ).toBeAttached();
});

test('in Korean, Home’s top leads to the Korean Mac app page', async ({
  page,
  request,
}) => {
  const html = await (await request.get('/ko')).text();
  expect(html).toContain('무엇을 만들까요?');
  expect(html).toContain('Mac 앱에서 AI와 만들기');

  const { home } = ui(page);
  await page.goto('/ko');
  await home.getByRole('link', { name: 'Mac 앱에서 AI와 만들기' }).click();
  await expect(page).toHaveURL(/\/ko\/desktop$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean Mac app page');
});

test('the Mac app page says what it adds, and that the download is coming', async ({
  page,
}) => {
  await page.goto('/desktop');
  const heading = page.getByRole('heading', {
    level: 1,
    name: 'Free photo editor app for Mac',
  });
  await heading.scrollIntoViewIfNeeded();
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle(/Free photo editor app for Mac/);
  // No release yet: no link to a file that isn't there.
  await expect(
    page.getByRole('button', { name: 'Coming soon for Mac' }),
  ).toBeDisabled();
  await expect(
    page.getByRole('link', { name: 'Download for Mac' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Edit with Claude' }),
  ).toBeAttached();
  const jsonLd = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  expect(jsonLd.join('')).toContain('"SoftwareApplication"');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('the site’s own link leads to the Mac app, and an open photo stays open', async ({
  page,
}) => {
  const { home, topBar } = ui(page);
  await page.goto('/');
  await home.getByRole('link', { name: 'See the Mac app' }).click();
  await expect(page).toHaveURL(/\/desktop$/);

  await page.goto('/');
  await openWithPicker(page, [photo('kept.png')]);
  await topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await home.getByRole('link', { name: 'See the Mac app' }).click();
  await expect(page).toHaveURL(/\/desktop$/);
  // Home again, with the photo still open behind it: Recent opens it.
  await expect(home.getByRole('button', { name: /^kept\.png/ })).toBeVisible();
});

test('the sitemap and llms.txt list the Mac app', async ({ request }) => {
  expect(await (await request.get('/sitemap.xml')).text()).toContain(
    '/desktop</loc>',
  );
  expect(await (await request.get('/llms.txt')).text()).toContain(
    'Desktop app for Mac',
  );
});
