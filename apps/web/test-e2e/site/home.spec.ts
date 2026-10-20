import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/*
 * The home page as the web ships it: the Mac app's page (what it does, the
 * download to come, how Claude joins in, questions), with no studio.
 */

test('the home page says what the Mac app does, and that the download is coming', async ({
  page,
}) => {
  await page.goto('/');
  const heading = page.getByRole('heading', {
    level: 1,
    name: 'Edit by hand. Or just say it.',
  });
  await heading.scrollIntoViewIfNeeded();
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle(/Free photo editor app for Mac/);
  // No release yet: no link to a file that isn't there.
  const coming = page.getByRole('button', { name: 'Coming soon for Mac' });
  await expect(coming).toHaveCount(2);
  for (const button of await coming.all()) await expect(button).toBeDisabled();
  await expect(
    page.getByRole('link', { name: 'Download for Mac' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Claude sets the layers' }),
  ).toBeAttached();
  const jsonLd = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  expect(jsonLd.join('')).toContain('"SoftwareApplication"');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('a page’s FAQ answers open and close', async ({ page }) => {
  await page.goto('/');
  const question = page.getByText('Is the Mac app free?');
  const answer = page.getByText(/^Yes\. The app is free and shows no ads/);
  await question.scrollIntoViewIfNeeded();
  await expect(answer).toBeHidden();
  await question.click();
  await expect(answer).toBeVisible();
  await question.click();
  await expect(answer).toBeHidden();
});

test('the sitemap has no /desktop page, and llms.txt says the editor is the Mac app', async ({
  request,
}) => {
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain(
    '/desktop',
  );
  expect(await (await request.get('/llms.txt')).text()).toContain(
    'The editor is the Mac app.',
  );
});
