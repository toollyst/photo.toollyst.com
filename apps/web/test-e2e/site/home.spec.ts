import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { holdPictures, storyPicture, watchStoryFrames } from './pictures';

/*
 * The home page as the web ships it: the desktop app's page (a sample's
 * picture changing layer by layer, the two ways in, the samples in three
 * chapters, questions, every sample on a wall and the download to come),
 * with no studio.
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
    page.getByRole('heading', {
      level: 2,
      name: 'All made in the app. To be continued.',
    }),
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

/** Scrolls `fraction` (0–1) of the way through the layer story. */
const scrollStory = (page: Page, fraction: number) =>
  page.locator('section[data-part]').evaluate((story, along) => {
    const top = story.getBoundingClientRect().top + window.scrollY;
    const run = (story as HTMLElement).offsetHeight - window.innerHeight;
    window.scrollTo(0, top + along * run);
  }, fraction);

test('scrolling, the picture changes layer by layer and each is told in turn', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const hero = page.getByRole('heading', { level: 1 });
  await expect(hero).toBeVisible();
  // From the finished picture on, a drawn one is on screen in every frame.
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '08.webp', drawn: true }]);
  const frames = await watchStoryFrames(page);
  await scrollStory(page, 0.1);
  await expect(
    page.getByRole('heading', { name: 'Every step is a layer you can open.' }),
  ).toBeVisible();
  await expect(hero).toBeHidden();
  // Each step's picture, from our assets; the photo as opened comes first.
  await expect.poll(() => assets).toContain('photo/replays/dusk-house/01.webp');
  await expect(page.locator('[data-stack]')).toContainText('01 / 07');

  await scrollStory(page, 0.22);
  const first = page.getByRole('heading', { level: 3, name: 'Open the house' });
  await expect(first).toBeVisible();
  await expect(page.getByText('Step 1 of 7')).toBeVisible();
  await scrollStory(page, 0.55);
  await expect(first).toBeHidden();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Glow at the horizon' }),
  ).toBeVisible();
  await expect(page.locator('[data-stack]')).toContainText('04 / 07');
  await scrollStory(page, 0.99);
  await expect(
    page.getByRole('heading', {
      level: 3,
      name: 'Lamps on, lawn out of the dark',
    }),
  ).toBeVisible();
  const seen = await frames();
  expect(seen.frames).toBeGreaterThan(0);
  expect(seen.blank, 'frames with no picture').toBe(0);
  // A file opened into a later layer, and a check, are no layers of their own.
  await expect(
    page.getByRole('heading', {
      level: 3,
      name: 'Open the dusk sky',
      includeHidden: true,
    }),
  ).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await page
    .locator('section[data-part]')
    .getByRole('link', { name: 'Watch every step' })
    .click();
  await expect(page).toHaveURL(/\/samples\/dusk-house$/);
});

test('the first screen’s picture is asked for at once, and the other layers wait for it', async ({
  page,
}) => {
  const pictures = await holdPictures(page, 'dusk-house');
  // Held, the picture keeps the page from loading: on once it is parsed.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Our images' server is connected to before any of them is asked for.
  await expect(
    page.locator('link[rel="preconnect"][href="https://cdn.jsdelivr.net"]'),
  ).toHaveCount(1);
  // The finished picture alone, not lazy, ahead of everything else.
  const stage = page.locator('[data-stack] > div').first().locator('img');
  await expect(stage).toHaveCount(1);
  await expect(stage).toHaveAttribute('src', /\/08\.webp$/);
  await expect(stage).toHaveAttribute('loading', 'eager');
  await expect(stage).toHaveAttribute('fetchpriority', 'high');
  await expect.poll(() => pictures.asked).toEqual(['08.webp']);
  // Even with the story under way, the rest wait while it is coming.
  await scrollStory(page, 0.1);
  await expect(page.locator('section[data-part]')).toHaveAttribute(
    'data-part',
    '-1',
  );
  await expect(page.locator('[data-stack] img')).toHaveCount(1);
  expect(pictures.asked).toEqual(['08.webp']);
  // Once it is in: the photo as opened, the story's next picture.
  pictures.letGo();
  await expect.poll(() => pictures.asked).toContain('01.webp');
});

test('a layer whose picture is still coming keeps the last one on screen', async ({
  page,
}) => {
  const pictures = await holdPictures(page, 'dusk-house');
  pictures.letGo('05.webp');
  await page.goto('/');
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '08.webp', drawn: true }]);
  await scrollStory(page, 0.36);
  const stack = page.locator('[data-stack]');
  await expect(stack).toContainText('02 / 07');
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '03.webp', drawn: true }]);
  // On to the glow, whose picture hasn't come: the words move on, the
  // picture shown stays (drawn, never a blank frame).
  await scrollStory(page, 0.55);
  await expect(
    page.getByRole('heading', { level: 3, name: 'Glow at the horizon' }),
  ).toBeVisible();
  expect(pictures.asked).toContain('05.webp');
  const held = await storyPicture(page);
  expect(held).toHaveLength(1);
  expect(held[0].drawn).toBe(true);
  expect(held[0].file).not.toBe('05.webp');
  // Once it comes, it shows.
  pictures.letGo();
  await expect(stack).toContainText('04 / 07');
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '05.webp', drawn: true }]);
});

test('the story’s words sit beside the picture, clear of it', async ({
  page,
}) => {
  for (const width of [1024, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await scrollStory(page, 0.36);
    const words = page.locator('section[data-part] li.visible');
    await expect(words).toHaveCount(1);
    const [told, stack] = [
      await words.boundingBox(),
      await page.locator('[data-stack]').boundingBox(),
    ];
    if (!told || !stack) throw new Error('no words or picture');
    expect(told.x + told.width, `${width}`).toBeLessThanOrEqual(stack.x + 1);
    await expectNoCutText(page);
  }
});

test('with less motion, every layer is listed under the hero and nothing moves', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const story = page.locator('section[data-part]');
  const layers = story.getByRole('heading', { level: 3 });
  await expect(layers).toHaveCount(7);
  await layers.last().scrollIntoViewIfNeeded();
  await expect(layers.last()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
  await expect(story).toHaveAttribute('data-part', '-2');
});

test('the page ends on a wall of every sample, each leading to its replay', async ({
  page,
  assets,
}) => {
  await page.goto('/');
  const wall = page.getByRole('region', {
    name: 'All made in the app. To be continued.',
  });
  await wall.scrollIntoViewIfNeeded();
  // Each sample once for the reader; the drift's second run is for the eye.
  const links = wall.getByRole('link');
  await expect(links).toHaveCount(23);
  await expect(
    wall.getByText('23 samples · every step recorded'),
  ).toBeVisible();
  await expect(
    wall.getByRole('link', { name: 'A 3D esports logo', exact: true }),
  ).toHaveAttribute('href', '/samples/volt-3d');
  await expect
    .poll(() =>
      assets.some((path) => path.startsWith('photo/replays/volt-3d/')),
    )
    .toBe(true);

  // A mouse over the wall stops the drift, so a picture can be picked.
  await wall.hover();
  await expect
    .poll(() =>
      wall
        .locator('.site-wall-row')
        .first()
        .evaluate((row) => row.getAnimations()[0]?.playState),
    )
    .toBe('paused');
  // Any picture under the mouse, of any row.
  const spot = await wall.locator('a').evaluateAll((all) => {
    for (const link of all) {
      const box = link.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (hit && link.contains(hit))
        return { x, y, href: link.getAttribute('href') ?? '' };
    }
    return null;
  });
  if (!spot) throw new Error('no picture to pick');
  await page.mouse.click(spot.x, spot.y);
  await expect(page).toHaveURL(new RegExp(`${spot.href}$`));
  await expect(
    page.getByRole('heading', { level: 1, name: /, made by AI$/ }),
  ).toBeVisible();
});

test('the hero’s Watch the samples leads to the chapters of samples', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Watch the samples' }).click();
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: 'Retouch, relight, remove. Just ask.',
    }),
  ).toBeInViewport();
  for (const name of [
    'Posters, logos and charts. Vector to the last point.',
    'One look across every shot.',
  ])
    await expect(page.getByRole('heading', { level: 2, name })).toBeAttached();
  // How an AI connects is the app's to show, not the page's.
  await expect(
    page.getByRole('heading', { name: 'You decide what the AI may do.' }),
  ).toHaveCount(0);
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

test('the two ways’ pictures of the app follow the page’s theme', async ({
  page,
}) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    const panel = page
      .getByRole('region', {
        name: 'Your hands or your words. The same layers.',
      })
      .getByText('All settings')
      .locator('..');
    // The panel's colour as drawn, whatever notation the page gives it.
    const light = await panel.evaluate((element) => {
      const context = document.createElement('canvas').getContext('2d');
      if (!context) throw new Error('no canvas');
      context.fillStyle = getComputedStyle(element).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return (r + g + b) / 3 > 128;
    });
    expect(light, scheme).toBe(scheme === 'light');
  }
});

test('each chapter compares whole pictures, in their own shape', async ({
  page,
}) => {
  await page.goto('/');
  // Photos: the people cleared off the path, the tower whole.
  const photos = page.getByRole('region', {
    name: 'Retouch, relight, remove. Just ask.',
  });
  await expect(
    photos.getByRole('img', { name: /, before$/ }).first(),
  ).toHaveAttribute('src', /eiffel-crowd\/01\.webp/);
  // Many photos: every shot, first on the table and then all matched.
  const many = page.getByRole('region', {
    name: 'One look across every shot.',
  });
  await expect(many.getByRole('img', { name: /, before$/ })).toHaveAttribute(
    'src',
    /shop-listing\/01\.webp/,
  );
  await expect(many.getByRole('img', { name: /, after$/ })).toHaveAttribute(
    'src',
    /shop-listing\/09\.webp/,
  );
  for (const [chapter, ratio] of [
    [photos, 1080 / 720],
    [many, 2160 / 720],
  ] as const) {
    const frame = await chapter
      .getByRole('slider', { name: 'Before and after' })
      .locator('..')
      .boundingBox();
    if (!frame) throw new Error('no frame');
    expect(frame.width / frame.height).toBeCloseTo(ratio, 1);
  }
});
