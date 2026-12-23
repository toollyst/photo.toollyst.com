import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  layoutChanges,
  measureLayout,
  settle,
  test,
} from '../fixtures';
import { lookOf } from './look';
import { holdPictures } from './pictures';
import { bandOf, linesOf, stepsOf, tagOf } from './sample-page';
import { hydrated, placesOf, restsOn, scrollToLine } from './steps-scroll';

// A sample's page (the design canvas, 950): what an AI made in the app,
// step by step, from pictures drawn when it was recorded (docs/samples.md).
// Nothing runs.

/**
 * The cards' places (their list items: a card's own tilt aside), the band
 * and its two parts (the progress inside moves on purpose).
 */
const PLACES = '#steps ol > li, #steps div.sticky, #steps div.sticky > *';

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
  ).toHaveAttribute('aria-disabled', 'true');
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

test('a step’s card brings it to the picture, and nothing else moves', async ({
  page,
}) => {
  await page.goto('/samples/noodle-pattern');
  await hydrated(page);
  const line = stepsOf(page).getByRole('listitem').nth(3).getByRole('button');
  await line.scrollIntoViewIfNeeded();
  // The card is scrolled to the line: the cards keep their places in the page.
  const before = await placesOf(page);
  await line.click();
  await expect(line).toHaveAttribute('aria-current', 'step');
  await expect(tagOf(page)).toHaveText(/^Step 04 \//);
  await expect(
    stepsOf(page).getByRole('img', {
      name: 'A repeat pattern for takeout paper, step 4 of 7: Make the patterns',
    }),
  ).toBeVisible();
  await expect.poll(() => restsOn(page, 3)).toBe(true);
  expect(await placesOf(page)).toEqual(before);
  // A mouse over a card moves nothing either.
  const card = stepsOf(page).getByRole('listitem').nth(5);
  await card.scrollIntoViewIfNeeded();
  const still = await measureLayout(page, PLACES);
  await card.hover();
  await settle(page);
  expect(layoutChanges(still, await measureLayout(page, PLACES))).toEqual([]);
});

test('the step before and the next, by mouse and by keys, said to a reader', async ({
  page,
}) => {
  await page.goto('/samples/coffee-year');
  await hydrated(page);
  // At the last card (the scroll leads: where the buttons are, it picks a step).
  await scrollToLine(page, 9);
  await expect(tagOf(page)).toHaveText('Step 10 / 10');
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
  // At the last step the way on rests, still holding the keys' place.
  await page.keyboard.press('Enter');
  await expect(tagOf(page)).toHaveText('Step 10 / 10');
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(tagOf(page)).toHaveText('Step 10 / 10');
  // It looks like the one that goes (line, shadow, colour), but takes no aim.
  await page.mouse.move(0, 0);
  await next.blur();
  // (once their shadows have eased back from the focus ring and the mouse)
  await expect
    .poll(async () => {
      const resting = JSON.stringify(await lookOf(next));
      const going = JSON.stringify({
        ...(await lookOf(back)),
        cursor: 'default',
      });
      return resting === going ? 'alike' : `${resting} vs ${going}`;
    })
    .toBe('alike');
  // A card is a button to the keys too.
  await stepsOf(page).getByRole('button', { name: /^02/ }).focus();
  await page.keyboard.press('Enter');
  await expect(tagOf(page)).toHaveText('Step 02 / 10');
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(back).toHaveAttribute('aria-disabled', 'true');
  await expect(back).toBeFocused();
});

test('Play goes through the steps from the first, until one is picked', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto('/samples/coffee-year');
  await hydrated(page);
  await page.getByRole('link', { name: 'Play the 10 steps' }).click();
  await expect(page).toHaveURL(/#steps$/);
  await expect(tagOf(page)).toHaveText('Step 01 / 10');
  // The card's smooth scroll takes real time: a clock run on past it
  // midway takes the scroll for cut short.
  await expect.poll(() => restsOn(page, 0)).toBe(true);
  await page.clock.runFor(2500);
  await expect(tagOf(page)).toHaveText('Step 02 / 10');
  // A step picked holds it.
  await stepsOf(page).getByRole('button', { name: /^05/ }).click();
  await expect(tagOf(page)).toHaveText('Step 05 / 10');
  await page.clock.runFor(10000);
  await expect(tagOf(page)).toHaveText('Step 05 / 10');
});

test('Play stops when the tab is hidden', async ({ page }) => {
  await page.clock.install();
  await page.goto('/samples/coffee-year');
  await hydrated(page);
  await page.getByRole('link', { name: 'Play the 10 steps' }).click();
  await expect(tagOf(page)).toHaveText('Step 01 / 10');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(10000);
  await expect(tagOf(page)).toHaveText('Step 01 / 10');
});

test('Play pressed again is said again, at the step already said', async ({
  page,
}) => {
  await page.goto('/samples/coffee-year');
  await hydrated(page);
  const play = page.getByRole('link', { name: 'Play the 10 steps' });
  const live = stepsOf(page).locator('[aria-live="polite"]');
  await play.click();
  await expect(live).toHaveText(/^Step 1 of 10: /);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // A live region that does not change says nothing: it must change.
  await live.evaluate((region) => {
    const seen = { changes: 0 };
    (window as unknown as { seen: typeof seen }).seen = seen;
    new MutationObserver((records) => {
      seen.changes += records.length;
    }).observe(region, { childList: true, characterData: true, subtree: true });
  });
  await play.click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { seen: { changes: number } }).seen.changes,
      ),
    )
    .toBeGreaterThan(0);
  await expect(live).toHaveText(/^Step 1 of 10: /);
});

test.describe('with less motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Play only goes to the first step', async ({ page }) => {
    await page.clock.install();
    await page.goto('/samples/coffee-year');
    await hydrated(page);
    await page.getByRole('link', { name: 'Play the 10 steps' }).click();
    await expect(tagOf(page)).toHaveText('Step 01 / 10');
    await page.clock.runFor(10000);
    await expect(tagOf(page)).toHaveText('Step 01 / 10');
  });
});

test('the checks are on mint, every other step on a card', async ({ page }) => {
  await page.goto('/samples/product-ad');
  await hydrated(page);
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

test('the tape names the tools and layers the AI used, only as recorded, and never runs out', async ({
  page,
}) => {
  const tape = page.locator('main [data-bleed]').first();
  await page.goto('/samples/dusk-house');
  await expect(tape).toContainText('replace_sky');
  await expect(tape).toContainText('add_layer');
  await page.goto('/samples/magazine-spread');
  await expect(tape).not.toContainText('…');
  // A sample with few: half the tape is still wider than a wide window.
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto('/samples/cathedral-panorama');
  const half = await tape
    .locator('.pop-tape')
    .evaluate((run) => (run as HTMLElement).scrollWidth / 2);
  expect(half).toBeGreaterThan(1920 + 80);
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

test('the picture stays in place beside the cards as they go by', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  const cards = stepsOf(page).getByRole('listitem');
  await cards.nth(2).scrollIntoViewIfNeeded();
  // Scrolled at once (a wheel's scroll goes on after it returns): the band
  // is stuck by the time it is read.
  await page.evaluate(() => window.scrollBy({ top: 200, behavior: 'instant' }));
  await expect(bandOf(page)).toBeInViewport();
  const at = await bandOf(page).boundingBox();
  await cards.nth(11).scrollIntoViewIfNeeded();
  await expect(bandOf(page)).toBeInViewport();
  const after = await bandOf(page).boundingBox();
  if (!at || !after) throw new Error('no band');
  expect(after.y).toBeCloseTo(at.y, 0);
  expect(after.x).toBeCloseTo(at.x, 0);
});

test('another sample starts on its own finished picture', async ({ page }) => {
  await page.goto('/samples/dusk-house');
  await hydrated(page);
  await stepsOf(page).getByRole('button', { name: /^03/ }).click();
  await expect(tagOf(page)).toHaveText('Step 03 / 9');
  await page
    .getByRole('region', { name: 'More samples' })
    .getByRole('link', { name: /^A serum launch ad/ })
    .click();
  await expect(page).toHaveURL(/\/samples\/product-ad$/);
  await expect(tagOf(page)).toHaveText('Step 12 / 12');
  await expect(
    stepsOf(page).getByRole('img', {
      name: 'A serum launch ad, step 12 of 12: Final check',
    }),
  ).toBeVisible();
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
  await expect(tagOf(page)).toHaveText('단계 12 / 12');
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
      const labels = [
        page.getByRole('link', { name: /^(All samples|모든 샘플)$/ }),
        page.getByRole('link', { name: /^(Play the|\d+단계 재생)/ }),
        page.getByRole('link', { name: /^(See all|\d+개 모두)/ }),
        tagOf(page),
        // The kind and how long it took, over the title.
        page.getByText(/^(Design|디자인) · /),
        // Each card's count of steps.
        ...(await page
          .getByRole('region', { name: /^(More samples|다른 샘플)$/ })
          .getByText(/^(\d+ steps|\d+단계)$/)
          .all()),
      ];
      for (const label of labels)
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
  await expect(bar.getByRole('link', { name: 'Connect AI' })).toHaveCount(0);
  await bar.getByRole('link', { name: 'Questions' }).click();
  await expect(page).toHaveURL(/\/#questions$/);
  await expect(
    page.getByRole('heading', { name: 'Before you download' }),
  ).toBeInViewport();
});

test('a sample’s page says whose photo it works on, where from and under what license', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  const credit = page.getByText(/^Photo credit: /);
  await expect(credit).toHaveText(
    'Photo credit: Avtar Singh on Unsplash (Unsplash License)',
  );
  await expect(
    credit.getByRole('link', { name: 'Avtar Singh' }),
  ).toHaveAttribute('href', 'https://unsplash.com/photos/MkuwnDkT1s0');
  await expect(
    credit.getByRole('link', { name: 'Unsplash License' }),
  ).toHaveAttribute('href', 'https://unsplash.com/license');
  // Share-alike photos: each work's page, the license, what was done to them.
  await page.goto('/samples/cathedral-panorama');
  const shared = page.getByText(/^Photo credits: /);
  await expect(shared).toHaveText(
    'Photo credits: Artem Topchiy (1, 2, 3) on Wikimedia Commons (CC BY-SA 3.0, three shots stitched and corrected, shared under the same license)',
  );
  await expect(
    shared.getByRole('link', { name: 'Photo 2 by Artem Topchiy' }),
  ).toHaveAttribute(
    'href',
    /^https:\/\/commons\.wikimedia\.org\/wiki\/File:2012-07-11_.+_2\)\.jpg$/,
  );
  // Several photographers, each once, with each photo's page.
  await page.goto('/samples/wedding-book');
  await expect(page.getByText(/^Photo credits: /)).toHaveText(
    'Photo credits: Jakob Owens (1, 2) on Unsplash (Unsplash License) · Ben Atkins (1, 2) on Unsplash (Unsplash License)',
  );
  // A collection's photo, said as the collection holds it.
  await page.goto('/samples/old-portrait');
  await expect(page.getByText(/^Photo credit: /)).toHaveText(
    'Photo credit: Library of Congress, Prints & Photographs Division (No known restrictions on publication)',
  );
  await page.goto('/samples/noodle-pattern');
  await expect(
    page.getByText('Drawn on a blank canvas, no photo'),
  ).toBeVisible();
  await page.goto('/ko/samples/product-ad');
  await expect(page.getByText(/^사진 출처: /)).toHaveText(
    '사진 출처: Unsplash의 Avtar Singh (Unsplash 라이선스)',
  );
  await expectNoHorizontalOverflow(page);
});
