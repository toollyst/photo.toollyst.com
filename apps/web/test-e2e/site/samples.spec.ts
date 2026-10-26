import type { Locator, Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { holdPictures } from './pictures';

// A sample's page (the design canvas, 950): what an AI made in the app,
// step by step, from pictures drawn when it was recorded (docs/samples.md).
// Nothing runs.

/** The steps: the picture that stays, its controls and every card. */
const stepsOf = (page: Page) =>
  page.getByRole('region', { name: /^Step by step\. Each one a layer\.$/ });

/** The step the picture shows, by its tag ("Step 09 / 12"). */
const tagOf = (page: Page) => stepsOf(page).getByText(/^Step \d+ \/ \d+$/);

/** How many lines a one-line label's words take (its icon aside). */
const linesOf = (label: Locator) =>
  label.evaluate((element) => {
    const tops = new Set<number>();
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects())
        if (rect.width > 0) tops.add(Math.round(rect.top));
    }
    return tops.size;
  });

test('a sample’s page says what was asked, beside the finished picture, then every step', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  const top = page.getByRole('region', {
    name: 'A serum launch ad, made by AI.',
  });
  await expect(top.getByText('They asked')).toBeVisible();
  await expect(top).toContainText('Turn this plain shot of our serum bottle');
  await expect(
    top.getByRole('img', { name: 'A serum launch ad, finished' }),
  ).toBeVisible();
  await expect(top.getByText(/^Photos · 12 steps/)).toBeVisible();
  await expect(top.getByRole('link', { name: 'All samples' })).toHaveAttribute(
    'href',
    '/samples',
  );
  // The page's title for search is as before.
  await expect(page).toHaveTitle(/A serum launch ad, made by AI/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/samples\/product-ad$/,
  );
  // Every step a card; the picture starts on the finished one.
  await expect(stepsOf(page).getByRole('listitem')).toHaveCount(12);
  await expect(tagOf(page)).toHaveText('Step 12 / 12');
  await expect(
    stepsOf(page).getByRole('button', { name: 'Next step' }),
  ).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('every step is in the page’s HTML, and Play is a way down to them', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/samples/product-ad');
  const cards = stepsOf(page).getByRole('listitem');
  await expect(cards).toHaveCount(12);
  await expect(cards.nth(8)).toContainText('The product line');
  await expect(
    page.getByRole('link', { name: 'Play the 12 steps' }),
  ).toHaveAttribute('href', '#steps');
  await context.close();
});

test('a step’s card brings it to the picture, and the others stay put', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  const cards = stepsOf(page).getByRole('listitem');
  const places = () =>
    cards.evaluateAll((items) =>
      items.map((item) => [
        (item as HTMLElement).offsetTop,
        (item as HTMLElement).offsetHeight,
      ]),
    );
  const before = await places();
  const line = stepsOf(page).getByRole('button', { name: /^09\s*The product/ });
  await line.click();
  await expect(line).toHaveAttribute('aria-current', 'step');
  await expect(tagOf(page)).toHaveText('Step 09 / 12');
  await expect(
    stepsOf(page).getByRole('img', {
      name: 'A serum launch ad, step 9 of 12: The product line',
    }),
  ).toBeVisible();
  expect(await places()).toEqual(before);
});

test('the step before and the next, by mouse and by keys, said to a reader', async ({
  page,
}) => {
  await page.goto('/samples/coffee-year');
  const back = stepsOf(page).getByRole('button', { name: 'Step before' });
  await back.click();
  await expect(tagOf(page)).toHaveText('Step 09 / 10');
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(tagOf(page)).toHaveText('Step 08 / 10');
  await expect(stepsOf(page).locator('[aria-live="polite"]')).toHaveText(
    /^Step 8 of 10: /,
  );
  const next = stepsOf(page).getByRole('button', { name: 'Next step' });
  await next.focus();
  await page.keyboard.press('Space');
  await expect(tagOf(page)).toHaveText('Step 09 / 10');
  // A card is a button to the keys too.
  await stepsOf(page).getByRole('button', { name: /^02/ }).focus();
  await page.keyboard.press('Enter');
  await expect(tagOf(page)).toHaveText('Step 02 / 10');
});

test('Play goes through the steps from the first, until one is picked', async ({
  page,
}) => {
  await page.goto('/samples/coffee-year');
  await page.getByRole('link', { name: 'Play the 10 steps' }).click();
  await expect(page).toHaveURL(/#steps$/);
  await expect(tagOf(page)).toHaveText('Step 01 / 10');
  await expect(tagOf(page)).toHaveText('Step 02 / 10', { timeout: 6000 });
  // A step picked holds it.
  await stepsOf(page).getByRole('button', { name: /^05/ }).click();
  await expect(tagOf(page)).toHaveText('Step 05 / 10');
  await page.waitForTimeout(3000);
  await expect(tagOf(page)).toHaveText('Step 05 / 10');
});

test.describe('with less motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Play only goes to the first step', async ({ page }) => {
    await page.goto('/samples/coffee-year');
    await page.getByRole('link', { name: 'Play the 10 steps' }).click();
    await expect(tagOf(page)).toHaveText('Step 01 / 10');
    await page.waitForTimeout(3000);
    await expect(tagOf(page)).toHaveText('Step 01 / 10');
  });
});

test('the checks are on mint, every other step on a card', async ({ page }) => {
  await page.goto('/samples/product-ad');
  // Away from the last (the one shown is violet).
  await stepsOf(page).getByRole('button', { name: /^01/ }).click();
  const cards = await stepsOf(page)
    .getByRole('listitem')
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons
        .filter((button) => !button.hasAttribute('aria-current'))
        .map((button) => ({
          check: /\bcheck\b/.test(
            button.querySelector('span:nth-child(3)')?.textContent ?? '',
          ),
          mint: button.classList.contains('bg-pop-field-mint'),
        })),
    );
  expect(cards.some((card) => card.check)).toBe(true);
  for (const card of cards) expect(card.mint).toBe(card.check);
});

test('the tape names the tools the AI called, only as recorded', async ({
  page,
}) => {
  await page.goto('/samples/dusk-house');
  const tape = page.locator('main [data-bleed]').first();
  await expect(tape).toContainText('replace_sky');
  await page.goto('/samples/magazine-spread');
  await expect(page.locator('main [data-bleed]').first()).not.toContainText(
    '…',
  );
});

test('a sample’s finished picture comes first, and each step’s a little before it is shown', async ({
  page,
}) => {
  const pictures = await holdPictures(page, 'coffee-year');
  // Held, the picture keeps the page from loading: on once it is parsed.
  await page.goto('/samples/coffee-year', { waitUntil: 'domcontentloaded' });
  const finished = page.getByRole('img', {
    name: 'A year in coffee, in charts, finished',
  });
  await expect(finished).toHaveAttribute('src', /\/10\.webp$/);
  await expect(finished).toHaveAttribute('loading', 'eager');
  await expect(finished).toHaveAttribute('fetchpriority', 'high');
  await expect.poll(() => [...new Set(pictures.asked)]).toEqual(['10.webp']);
  // Once it is in, the first two steps'; on to the third, up to the fifth.
  pictures.letGo();
  const asked = () => [...new Set(pictures.asked)].sort();
  await expect.poll(asked).toEqual(['01.webp', '02.webp', '10.webp']);
  await stepsOf(page).getByRole('button', { name: /^03/ }).click();
  await expect(tagOf(page)).toHaveText('Step 03 / 10');
  await expect.poll(asked).toContain('05.webp');
  expect(asked()).not.toContain('06.webp');
});

test('the picture stays beside the cards as they go by', async ({ page }) => {
  await page.goto('/samples/product-ad');
  await stepsOf(page).getByRole('listitem').nth(10).scrollIntoViewIfNeeded();
  const picture = await tagOf(page).boundingBox();
  if (!picture) throw new Error('no picture');
  expect(picture.y).toBeGreaterThan(0);
  expect(picture.y).toBeLessThan(800);
});

test('the samples after it close the page, each to its own', async ({
  page,
  assets,
}) => {
  await page.goto('/samples/dusk-house');
  const more = page.getByRole('region', { name: 'More samples' });
  const cards = more.getByRole('listitem');
  await expect(cards).toHaveCount(5);
  await expect(
    more.getByRole('link', { name: /^A serum launch ad/ }),
  ).toHaveAttribute('href', '/samples/product-ad');
  await expect(
    more.getByRole('link', { name: /^A listing photo at dusk/ }),
  ).toHaveCount(0);
  // Counted from the samples there are.
  await expect(more.getByRole('link', { name: 'See all 22' })).toHaveAttribute(
    'href',
    '/samples',
  );
  await more.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      assets.some((path) => path.startsWith('photo/replays/product-ad/')),
    )
    .toBe(true);
  await more.getByRole('link', { name: /^A serum launch ad/ }).click();
  await expect(page).toHaveURL(/\/samples\/product-ad$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'A serum launch ad, made by AI.',
    }),
  ).toBeVisible();
});

test('the Korean page speaks Korean', async ({ page }) => {
  await page.goto('/ko/samples/product-ad');
  await expect(
    page.getByRole('heading', { level: 1, name: 'AI가 만든 세럼 출시 광고' }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByRole('link', { name: '12단계 재생' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'English' })).toHaveAttribute(
    'href',
    '/samples/product-ad',
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('the one-line labels stay on one line, in both languages', async ({
  page,
}) => {
  for (const path of ['/samples/campaign-sets', '/ko/samples/campaign-sets'])
    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      for (const label of [
        page.getByRole('link', { name: /^(All samples|모든 샘플)$/ }),
        page.getByRole('link', { name: /^(Play the|\d+단계 재생)/ }),
        page.getByRole('link', { name: /^(See all|\d+개 모두)/ }),
        page.getByText(/^(Step|단계) \d+ \/ \d+$/),
      ])
        expect(await linesOf(label), `${path} at ${width}`).toBe(1);
    }
});

test('crawlers find every sample, in both languages', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/samples/product-ad<');
  expect(sitemap).toContain('/ko/samples/volt-3d<');
  const llms = await (await request.get('/llms.txt')).text();
  expect(llms).toContain('[A 3D esports logo]');
});

test('a sample’s page has the home’s bar', async ({ page }) => {
  await page.goto('/samples/product-ad');
  const bar = page.getByRole('navigation', { name: 'Sections' });
  await expect(bar.getByRole('link', { name: 'Samples' })).toHaveAttribute(
    'href',
    '/samples',
  );
  await bar.getByRole('link', { name: 'Questions' }).click();
  await expect(page).toHaveURL(/\/#questions$/);
  await expect(
    page.getByRole('heading', { name: 'Before you download' }),
  ).toBeInViewport();
});
