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
 * The web points to the Mac app (the full editor, with AI agents): a page
 * of its own, and ways there from Start, the header and ⌘K.
 */

test('the Mac app page says what it adds, and that the download is coming', async ({
  page,
}) => {
  await page.goto('/desktop');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Free photo editor app for Mac',
    }),
  ).toBeVisible();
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
  ).toBeVisible();
  const jsonLd = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  expect(jsonLd.join('')).toContain('"SoftwareApplication"');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('Start and the header lead to the Mac app, and open photos stay', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'See the Mac app' }).click();
  await expect(page).toHaveURL(/\/desktop$/);

  await page.goto('/');
  await openWithPicker(page, [photo('kept.png')]);
  await page.getByRole('banner').getByRole('link', { name: 'Mac app' }).click();
  await expect(page).toHaveURL(/\/desktop$/);
  await expect(ui(page).photoRows).toHaveCount(1);
});

test('⌘K finds the Mac app, and connecting an agent leads there', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('claude');
  await page.getByRole('option', { name: 'Connect an AI agent…' }).click();
  await expect(page).toHaveURL(/\/desktop#agents$/);
  await expect(
    page.getByRole('heading', { name: 'Connect Claude' }),
  ).toBeVisible();
});

test('the sitemap and llms.txt list the Mac app', async ({ request }) => {
  expect(await (await request.get('/sitemap.xml')).text()).toContain(
    '/desktop</loc>',
  );
  expect(await (await request.get('/llms.txt')).text()).toContain(
    'Desktop app for Mac',
  );
});
