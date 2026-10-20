import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

// The site's samples: what Claude made in the Mac app, replayed from
// pictures drawn when it was recorded (docs/samples.md). Nothing runs.

test('the home lists the samples, and a card opens its replay', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const samples = page.getByRole('region', {
    name: 'Made in the app. Watch how.',
  });
  await expect(samples.getByRole('link')).toHaveCount(6);
  await expect(
    samples.getByRole('link', { name: /Rooftop party poster/ }),
  ).toHaveAttribute('href', '/samples/rooftop');
  // Each card shows the finished picture, from our assets.
  await expect.poll(() => assets).toContain('photo/replays/rooftop/11.webp');

  await samples.getByRole('link', { name: /Jazz night ticket/ }).click();
  await expect(page).toHaveURL(/\/samples\/jazz-ticket$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Jazz night ticket, made by Claude',
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/Jazz night ticket, made by Claude/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/samples\/jazz-ticket$/,
  );
});

test.describe('with less motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a replay waits, then steps by its marks and its list, without moving', async ({
    page,
  }) => {
    await page.goto('/samples/rooftop');
    const replay = page.getByRole('region', { name: 'Replay' });
    const controls = replay.getByRole('group', { name: 'Replay controls' });
    await expect(replay.getByText('Step 1 of 11')).toBeVisible();
    await expect(
      replay.getByRole('img', { name: 'Step 1: Open the photo' }),
    ).toBeVisible();
    // Where the controls sit in the replay (the page may scroll to a click).
    const place = async () => {
      const [outer, inner] = await Promise.all([
        replay.boundingBox(),
        controls.boundingBox(),
      ]);
      return outer && inner
        ? { x: inner.x - outer.x, y: inner.y - outer.y, height: outer.height }
        : null;
    };
    const before = await place();

    await controls
      .getByRole('button', { name: 'Shade under the title' })
      .click();
    await expect(replay.getByText('Step 8 of 11')).toBeVisible();
    await expect(
      replay.getByRole('img', { name: 'Step 8: Shade under the title' }),
    ).toBeVisible();
    // What is said is announced as it changes.
    await expect(replay.locator('[aria-live="polite"]')).toHaveText(
      'The shade went on top of the title. I move it under, so the name sits on the dark.',
    );
    await expect(
      controls.getByRole('button', { name: 'Shade under the title' }),
    ).toHaveAttribute('aria-current', 'step');
    // The longest words have their room already: nothing below moves.
    expect(await place()).toEqual(before);

    await page
      .getByRole('list')
      .getByRole('button', { name: /Warmer evening light/ })
      .click();
    await expect(replay.getByText('Step 3 of 11')).toBeVisible();

    await controls.getByRole('button', { name: 'Play' }).click();
    await expect(replay.getByText('Step 4 of 11')).toBeVisible({
      timeout: 5000,
    });
    await controls.getByRole('button', { name: 'Pause' }).click();
    await expectNoCutText(page);
  });
});

test('a replay plays on its own', async ({ page }) => {
  await page.goto('/samples/spring-menu');
  const replay = page.getByRole('region', { name: 'Replay' });
  await expect(replay.getByText('Step 2 of 9')).toBeVisible({ timeout: 5000 });
  await expect(replay.getByRole('button', { name: 'Pause' })).toBeVisible();
});

test('the Korean replay speaks Korean', async ({ page }) => {
  await page.goto('/ko/samples/rooftop');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Claude가 만든 루프톱 파티 포스터',
    }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByRole('link', { name: 'English' })).toHaveAttribute(
    'href',
    '/samples/rooftop',
  );
  await expectNoHorizontalOverflow(page);
});

test('crawlers find every sample, in both languages', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/samples/rooftop<');
  expect(sitemap).toContain('/ko/samples/jazz-ticket<');
  const llms = await (await request.get('/llms.txt')).text();
  expect(llms).toContain('[Bakery ring logo]');
});
