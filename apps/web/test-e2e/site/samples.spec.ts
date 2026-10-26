import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { holdPictures } from './pictures';

// The site's samples: what an AI made in the app, replayed from
// pictures drawn when it was recorded (docs/samples.md). Nothing runs.

test('a replay’s row of more samples opens their replays', async ({
  page,
  assets,
}) => {
  await page.goto('/samples/dusk-house');
  const more = page.getByRole('list', { name: 'More samples' });
  // Every other sample, from the one after this.
  await expect(
    more.getByRole('link', { name: /A serum launch ad/ }),
  ).toHaveAttribute('href', '/samples/product-ad');
  await expect(
    more.getByRole('link', { name: /A listing photo at dusk/ }),
  ).toHaveCount(0);
  const ticket = more.getByRole('link', { name: /A 3D esports logo/ });
  await ticket.scrollIntoViewIfNeeded();
  // Each card shows the finished picture, from our assets.
  await expect
    .poll(() =>
      assets.some((path) => path.startsWith('photo/replays/volt-3d/')),
    )
    .toBe(true);

  await ticket.click();
  await expect(page).toHaveURL(/\/samples\/volt-3d$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'A 3D esports logo, made by AI',
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/A 3D esports logo, made by AI/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/samples\/volt-3d$/,
  );
});

test.describe('with less motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a replay starts on what was asked and what came of it, then follows the conversation', async ({
    page,
  }) => {
    await page.goto('/samples/product-ad');
    // What was asked comes first, under the title.
    await expect(
      page.getByRole('figure', { name: 'The request' }),
    ).toContainText('Turn this plain shot of our serum bottle');
    const replay = page.getByRole('region', { name: 'Replay' });
    // Beside the request, the finished ad.
    await expect(replay.getByText('The result')).toBeVisible();
    await expect(
      replay.getByRole('img', { name: 'A serum launch ad' }),
    ).toBeVisible();

    // A turn of the conversation brings its step to the picture.
    const chat = replay.getByRole('list', { name: 'Conversation' });
    const line = chat.getByRole('button', { name: /The product line/ });
    await line.click();
    await expect(line).toHaveAttribute('aria-current', 'step');
    await expect(replay.getByText('9 / 12')).toBeVisible();
    await expect(
      replay.getByRole('img', { name: 'Step 9: The product line' }),
    ).toBeVisible();
    await expectNoCutText(page);
  });
});

test('a replay’s finished picture comes first, and each step’s a little before it is read', async ({
  page,
}) => {
  const pictures = await holdPictures(page, 'coffee-year');
  // Held, the picture keeps the page from loading: on once it is parsed.
  await page.goto('/samples/coffee-year', { waitUntil: 'domcontentloaded' });
  const replay = page.getByRole('region', { name: 'Replay' });
  // The finished picture alone, not lazy, ahead of everything else.
  const result = replay.getByRole('img', {
    name: 'A year in coffee, in charts',
  });
  await expect(replay.locator('img')).toHaveCount(1);
  await expect(result).toHaveAttribute('src', /\/10\.webp$/);
  await expect(result).toHaveAttribute('loading', 'eager');
  await expect(result).toHaveAttribute('fetchpriority', 'high');
  await expect.poll(() => pictures.asked).toEqual(['10.webp']);
  // Once it is in, the first two steps'; reading on, the next.
  pictures.letGo();
  const asked = () => [...new Set(pictures.asked)].sort();
  await expect.poll(asked).toEqual(['01.webp', '02.webp', '10.webp']);
  await replay
    .locator('[data-step="2"]')
    .evaluate((turn) => turn.scrollIntoView({ block: 'center' }));
  await expect(replay.getByText('3 / 10')).toBeVisible();
  await expect.poll(asked).toContain('05.webp');
  expect(asked()).not.toContain('06.webp');
});

test('a replay shows the step being read', async ({ page }) => {
  await page.goto('/samples/coffee-year');
  const replay = page.getByRole('region', { name: 'Replay' });
  // Read down to the third turn: the picture follows.
  await replay
    .locator('[data-step="2"]')
    .evaluate((turn) => turn.scrollIntoView({ block: 'center' }));
  await expect(replay.getByText('3 / 10')).toBeVisible();
  await expect(
    replay.locator('[data-step="2"]').getByRole('button'),
  ).toHaveAttribute('aria-current', 'step');
  await expectNoHorizontalOverflow(page);
});

test('the Korean replay speaks Korean', async ({ page }) => {
  await page.goto('/ko/samples/product-ad');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'AI가 만든 세럼 출시 광고',
    }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByRole('link', { name: 'English' })).toHaveAttribute(
    'href',
    '/samples/product-ad',
  );
  await expectNoHorizontalOverflow(page);
});

test('crawlers find every sample, in both languages', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/samples/product-ad<');
  expect(sitemap).toContain('/ko/samples/volt-3d<');
  const llms = await (await request.get('/llms.txt')).text();
  expect(llms).toContain('[A 3D esports logo]');
});

test('a replay’s row of more samples has no scrollbar: a mouse near an end moves it', async ({
  page,
}) => {
  await page.goto('/samples/dusk-house');
  const row = page.getByRole('list', { name: 'More samples' });
  await row.scrollIntoViewIfNeeded();
  expect(
    await row.evaluate(
      (list) => (list as HTMLElement).offsetHeight - list.clientHeight,
    ),
  ).toBe(0);
  const next = page.getByRole('button', { name: 'Next samples' });
  const previous = page.getByRole('button', { name: 'Previous samples' });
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

test('a replay’s row of more samples starts at the page’s edge and runs to the window’s', async ({
  page,
}) => {
  for (const width of [1024, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/samples/dusk-house');
    const row = page.getByRole('list', { name: 'More samples' });
    await row.scrollIntoViewIfNeeded();
    const title = await page
      .getByRole('heading', { name: 'More samples' })
      .boundingBox();
    const first = await row.getByRole('listitem').first().boundingBox();
    const box = await row.boundingBox();
    if (!title || !first || !box) throw new Error('no row');
    const window = await page.evaluate(
      () => document.documentElement.clientWidth,
    );
    expect(Math.abs(first.x - title.x), `${width}`).toBeLessThan(1);
    expect(box.x, `${width}`).toBeLessThan(1);
    expect(Math.abs(box.x + box.width - window), `${width}`).toBeLessThan(1);
    await expectNoHorizontalOverflow(page);
  }
});

test('a sample card plays its steps while a mouse is over it', async ({
  page,
  assets,
}) => {
  await page.goto('/samples/dusk-house');
  const card = page
    .getByRole('list', { name: 'More samples' })
    .getByRole('link', { name: /A serum launch ad/ });
  await card.scrollIntoViewIfNeeded();
  // The ticks on the picture: lit up to the step shown.
  const lit = card.locator('[data-tick="lit"]');
  const ticks = card.locator('[data-tick]');
  const count = await ticks.count();
  await expect(lit).toHaveCount(count);
  await card.hover();
  await expect.poll(() => assets).toContain('photo/replays/product-ad/01.webp');
  await expect.poll(() => lit.count()).toBeGreaterThan(1);
  // Playing takes 900 ms a step, ten of them, as each picture comes.
  await expect.poll(() => lit.count(), { timeout: 25000 }).toBe(count);
  // Leaving shows the finished picture again.
  await page.mouse.move(0, 0);
  await expect(lit).toHaveCount(count);
});

test('a sample’s page has the home’s bar', async ({ page }) => {
  await page.goto('/samples/product-ad');
  const bar = page.getByRole('navigation', { name: 'Sections' });
  await expect(bar.getByRole('link', { name: 'Samples' })).toHaveAttribute(
    'href',
    '/#samples',
  );
  await expect(bar.getByRole('link', { name: 'Connect AI' })).toHaveCount(0);
  await bar.getByRole('link', { name: 'Questions' }).click();
  await expect(page).toHaveURL(/\/#questions$/);
  await expect(
    page.getByRole('heading', { name: 'Before you download' }),
  ).toBeInViewport();
});
