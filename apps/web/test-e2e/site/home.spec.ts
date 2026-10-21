import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/*
 * The home page as the web ships it: the desktop app's page (the app at
 * work on the samples, chapters of samples, the two ways in, how an AI
 * connects, questions, the download to come), with no studio.
 */

test('the home page says what the app does, and that the download is coming', async ({
  page,
}) => {
  await page.goto('/');
  const heading = page.getByRole('heading', {
    level: 1,
    name: 'Edit by hand. Or just say it.',
  });
  await heading.scrollIntoViewIfNeeded();
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle(/Free photo editor app for Mac and Windows/);
  // No release yet: no link to a file that isn't there.
  // The top's and the end's, and the bar's in short.
  const coming = page.getByRole('button', {
    name: 'Coming soon for Mac and Windows',
  });
  await expect(coming).toHaveCount(2);
  for (const button of await coming.all()) await expect(button).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Coming soon', exact: true }),
  ).toBeDisabled();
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
  const question = page.getByText('Is the app free?');
  const answer = page.getByText(/^Yes\. The app is free and shows no ads/);
  await question.scrollIntoViewIfNeeded();
  await expect(answer).toBeHidden();
  await question.click();
  await expect(answer).toBeVisible();
  await question.click();
  await expect(answer).toBeHidden();
});

test('the sitemap has no /desktop page, and llms.txt says the editor is the app', async ({
  request,
}) => {
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain(
    '/desktop',
  );
  expect(await (await request.get('/llms.txt')).text()).toContain(
    'The editor is the app for Mac and Windows.',
  );
});

test('the app at work plays the sample picked, and leads to its whole replay', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const samples = page.getByRole('group', { name: 'Samples' });
  const first = samples.getByRole('button', {
    name: 'A fashion magazine cover',
  });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  // The app at work's comes first; each chapter's feature has its own.
  const watch = page.getByRole('link', { name: 'Watch every step' }).first();
  await expect(watch).toHaveAttribute('href', '/samples/magazine-cover');

  const brand = samples.getByRole('button', {
    name: "A noodle shop's identity",
  });
  await brand.click();
  await expect(brand).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  // Its pictures come from our assets, as it was recorded.
  await expect
    .poll(() => assets)
    .toContain('photo/replays/noodle-brand/01.webp');
  await expect(watch).toHaveAttribute('href', '/samples/noodle-brand');
  await watch.click();
  await expect(page).toHaveURL(/\/samples\/noodle-brand$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: "A noodle shop's identity, made by AI",
    }),
  ).toBeVisible();
});

test('the app at work’s words sit under the picture, clear of it', async ({
  page,
}) => {
  for (const width of [1024, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const window = page.locator('.site-window-settle');
    const picture = window.locator('img').first().locator('xpath=..');
    const words = window.locator('[aria-live="polite"]');
    await expect(words).toBeVisible();
    const [under, over] = [
      await picture.boundingBox(),
      await words.boundingBox(),
    ];
    if (!under || !over) throw new Error('no picture or words');
    // The words start where the picture ends, so they never fade over it.
    expect(over.y, `${width}`).toBeGreaterThanOrEqual(
      under.y + under.height - 1,
    );
  }
});

test('a sample’s before and after sweeps once when it comes into view, then rests', async ({
  page,
}) => {
  await page.goto('/');
  const split = page
    .getByRole('region', { name: 'Retouch, relight, remove. Just ask.' })
    .getByRole('slider', { name: 'Before and after' });
  await expect(split).toHaveValue('52');
  // Where the handle goes, every frame for a while after it comes into view.
  const seen = split.evaluate(
    (input: HTMLInputElement) =>
      new Promise<number[]>((done) => {
        const values: number[] = [];
        const until = performance.now() + 6000;
        const look = () => {
          values.push(Number(input.value));
          if (performance.now() < until) requestAnimationFrame(look);
          else done(values);
        };
        requestAnimationFrame(look);
      }),
  );
  await split.scrollIntoViewIfNeeded();
  // To one side, the other, and back.
  const values = await seen;
  expect(Math.min(...values)).toBeLessThan(40);
  expect(Math.max(...values)).toBeGreaterThan(64);
  await expect(split).toHaveValue('52');
});

test('a sample’s before and after moves by the keys', async ({ page }) => {
  // Without the sweep, so the handle is where it rests.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const split = page
    .getByRole('region', { name: 'Retouch, relight, remove. Just ask.' })
    .getByRole('slider', { name: 'Before and after' });
  await split.scrollIntoViewIfNeeded();
  await expect(split).toHaveValue('52');
  await split.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(split).toHaveValue('50');
});
