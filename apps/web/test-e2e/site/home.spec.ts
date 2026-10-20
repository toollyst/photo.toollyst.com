import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/*
 * The home page as the web ships it: the Mac app's page (the app at work
 * on the samples, chapters of samples, the two ways in, how Claude joins
 * in, questions, the download to come), with no studio.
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
  // The bar's, the top's and the end's.
  const coming = page.getByRole('button', { name: 'Coming soon for Mac' });
  await expect(coming).toHaveCount(3);
  for (const button of await coming.all()) await expect(button).toBeDisabled();
  await expect(
    page.getByRole('link', { name: 'Download for Mac' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', {
      name: 'Your hands or your words. The same layers.',
    }),
  ).toBeAttached();
  await expect(
    page.getByRole('heading', { name: 'To be continued.' }),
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

test('the app at work plays the sample picked, and leads to its whole replay', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const samples = page.getByRole('group', { name: 'Samples' });
  const first = samples.getByRole('button', { name: 'Rooftop party poster' });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  // The app at work's comes first; each chapter's feature has its own.
  const watch = page.getByRole('link', { name: 'Watch every step' }).first();
  await expect(watch).toHaveAttribute('href', '/samples/rooftop');

  const badge = samples.getByRole('button', { name: 'Coffee roaster badge' });
  await badge.click();
  await expect(badge).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  // Its pictures come from our assets, as it was recorded.
  await expect.poll(() => assets).toContain('photo/replays/badge/01.webp');
  await expect(watch).toHaveAttribute('href', '/samples/badge');
  await watch.click();
  await expect(page).toHaveURL(/\/samples\/badge$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Coffee roaster badge, made by Claude',
    }),
  ).toBeVisible();
});

test('a sample’s before and after moves by the keys', async ({ page }) => {
  await page.goto('/');
  const split = page.getByRole('slider', { name: 'Before and after' });
  await split.scrollIntoViewIfNeeded();
  await expect(split).toHaveValue('52');
  await split.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(split).toHaveValue('50');
});
