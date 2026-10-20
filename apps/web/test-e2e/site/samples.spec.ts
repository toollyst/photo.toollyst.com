import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

// The site's samples: what an AI made in the app, replayed from
// pictures drawn when it was recorded (docs/samples.md). Nothing runs.

test('the home tells the samples in chapters, and a card opens its replay', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const photos = page.getByRole('region', {
    name: 'Retouch, relight, remove. Just ask.',
  });
  const design = page.getByRole('region', {
    name: 'Posters, logos and charts. Vector to the last point.',
  });
  const many = page.getByRole('region', {
    name: 'One look across every shot.',
  });
  // Each chapter's feature leads to its whole replay.
  const watch = (chapter: typeof photos) =>
    chapter.getByRole('link', { name: 'Watch every step' });
  await expect(watch(photos)).toHaveAttribute('href', '/samples/gallery');
  await expect(watch(design)).toHaveAttribute('href', '/samples/badge');
  await expect(watch(many)).toHaveAttribute('href', '/samples/series');
  await expect(
    many.getByRole('list', { name: 'As they were opened' }).getByRole('img'),
  ).toHaveCount(3);

  // The rest of a chapter's samples, in a row of their own.
  const more = photos.getByRole('list', { name: 'More samples' });
  await expect(
    more.getByRole('link', { name: /Moody black-and-white portrait/ }),
  ).toHaveAttribute('href', '/samples/portrait');
  await expect(
    more.getByRole('link', { name: /Clear the gallery/ }),
  ).toHaveCount(0);
  const ticket = design
    .getByRole('list', { name: 'More samples' })
    .getByRole('link', { name: /Jazz night ticket/ });
  await ticket.scrollIntoViewIfNeeded();
  // Each card shows the finished picture, from our assets.
  await expect
    .poll(() =>
      assets.some((path) => path.startsWith('photo/replays/jazz-ticket/')),
    )
    .toBe(true);

  await ticket.click();
  await expect(page).toHaveURL(/\/samples\/jazz-ticket$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Jazz night ticket, made by AI',
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/Jazz night ticket, made by AI/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/samples\/jazz-ticket$/,
  );
});

test('a design’s steps drag back to the start and play through', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const design = page.getByRole('region', {
    name: 'Posters, logos and charts. Vector to the last point.',
  });
  const steps = design.getByRole('slider', { name: 'Steps' });
  await steps.scrollIntoViewIfNeeded();
  // It starts on the finished badge.
  await expect(steps).toHaveValue('20');
  await expect(design.getByText('21 / 21')).toBeVisible();
  await steps.focus();
  await page.keyboard.press('Home');
  await expect(steps).toHaveValue('0');
  await expect(steps).toHaveAttribute(
    'aria-valuetext',
    'Step 1 of 21: A square canvas',
  );
  await expect(design.getByText('1 / 21')).toBeVisible();
  // Beside the picture, what was asked, kept in sight, then the chat so far:
  // each step the AI said and what it did, the newest at the bottom.
  await expect(
    design.getByRole('figure', { name: 'The request' }),
  ).toContainText('A round badge for our coffee roastery');
  const chat = design.getByRole('list', { name: 'Conversation' });
  await expect(chat.getByRole('listitem')).toHaveCount(1);
  await expect(chat.getByRole('listitem').last()).toContainText(
    'A square canvas',
  );
  await expect.poll(() => assets).toContain('photo/replays/badge/01.webp');
  await design.getByRole('button', { name: 'Play the steps' }).click();
  await expect(steps).toHaveValue('1');
  await expect(chat.getByRole('listitem')).toHaveCount(2);
  await expect(chat.getByRole('listitem').last()).toContainText(
    'The green disc',
  );
  await design.getByRole('button', { name: 'Pause' }).click();
  await expect(
    design.getByRole('button', { name: 'Play the steps' }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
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
      name: 'AI가 만든 루프톱 파티 포스터',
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

test('a row of more samples has no scrollbar: a mouse near an end moves it', async ({
  page,
}) => {
  await page.goto('/');
  const design = page.getByRole('region', {
    name: 'Posters, logos and charts. Vector to the last point.',
  });
  const row = design.getByRole('list', { name: 'More samples' });
  await row.scrollIntoViewIfNeeded();
  expect(
    await row.evaluate(
      (list) => (list as HTMLElement).offsetHeight - list.clientHeight,
    ),
  ).toBe(0);
  const next = design.getByRole('button', { name: 'Next samples' });
  const previous = design.getByRole('button', { name: 'Previous samples' });
  const box = await row.boundingBox();
  if (!box) throw new Error('no row');
  // In the middle, neither shows.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(next).toHaveCSS('opacity', '0');
  // Near the right end, the way on; at the start there is no way back.
  await page.mouse.move(box.x + box.width - 40, box.y + box.height / 2);
  await expect(next).toHaveCSS('opacity', '1');
  await next.click();
  await expect
    .poll(() => row.evaluate((list) => list.scrollLeft))
    .toBeGreaterThan(0);
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await expect(previous).toHaveCSS('opacity', '1');
  await expectNoHorizontalOverflow(page);
});

test('a sample card plays its steps while a mouse is over it', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const photos = page.getByRole('region', {
    name: 'Retouch, relight, remove. Just ask.',
  });
  const card = photos
    .getByRole('list', { name: 'More samples' })
    .getByRole('link', { name: /Moody black-and-white portrait/ });
  await card.scrollIntoViewIfNeeded();
  // The ticks under the picture: lit up to the step shown.
  const lit = card.locator('span[aria-hidden] > span.bg-background');
  const ticks = card.locator('span[aria-hidden] > span');
  const count = await ticks.count();
  await expect(lit).toHaveCount(count);
  await card.hover();
  await expect.poll(() => assets).toContain('photo/replays/portrait/01.webp');
  await expect.poll(() => lit.count()).toBeGreaterThan(1);
  await expect.poll(() => lit.count(), { timeout: 15000 }).toBe(count);
  // Leaving shows the finished picture again.
  await page.mouse.move(0, 0);
  await expect(lit).toHaveCount(count);
});

test('a sample’s page has the home’s bar', async ({ page }) => {
  await page.goto('/samples/rooftop');
  const bar = page.getByRole('navigation', { name: 'Sections' });
  await expect(bar.getByRole('link', { name: 'Samples' })).toHaveAttribute(
    'href',
    '/#samples',
  );
  await expect(bar.getByRole('link', { name: 'Connect AI' })).toHaveAttribute(
    'href',
    '/#ai',
  );
  await bar.getByRole('link', { name: 'Questions' }).click();
  await expect(page).toHaveURL(/\/#questions$/);
  await expect(
    page.getByRole('heading', { name: 'Before you download' }),
  ).toBeInViewport();
});
