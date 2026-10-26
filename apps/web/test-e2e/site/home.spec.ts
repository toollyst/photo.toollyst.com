import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { lookOf } from './look';
import { holdPictures, storyPicture } from './pictures';

/*
 * The home page as the web ships it: the desktop app's page (the design
 * canvas, 930: an album cover building itself layer by layer, a serum
 * bottle made into its ad, a brand sheet step by step, a set of photos matched, questions,
 * every sample on a wall and the download to come), with no studio.
 */

const AD = 'Light the room. Keep the bottle.';
const MANY = 'One look across every shot.';

test('the home page says what the app does, and that the download is coming', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: /Just say it\.$/ }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/Free photo editor app for Mac and Windows/);
  // No release yet: no link to a file that isn't there.
  // The first screen's and the end's, and the bar's in short.
  const coming = page.getByRole('button', {
    name: 'Coming soon for Mac and Windows',
  });
  await expect(coming).toHaveCount(2);
  for (const button of await coming.all()) {
    await expect(button).toBeDisabled();
    // Shaped like the primary it will be: its line and shadow, no dashes.
    expect(await lookOf(button)).toMatchObject({
      borderStyle: 'solid',
      cursor: 'default',
    });
    expect((await lookOf(button)).boxShadow).not.toBe('none');
  }
  await expect(
    page.getByRole('button', { name: 'Coming soon', exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole('link', { name: 'Download for Mac' }),
  ).toHaveCount(0);
  for (const name of [
    AD,
    'Posters, logos and charts. Vector to the last point.',
    MANY,
    'Before you download',
    'All made in the app. To be continued.',
  ])
    await expect(page.getByRole('heading', { level: 2, name })).toBeAttached();
  const jsonLd = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  expect(jsonLd.join('')).toContain('"SoftwareApplication"');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('the bar leads to the samples and to the home’s sections', async ({
  page,
}) => {
  await page.goto('/');
  const bar = page.getByRole('navigation', { name: 'Sections' });
  await bar.getByRole('link', { name: 'Questions' }).click();
  await expect(page).toHaveURL(/\/#questions$/);
  await expect(
    page.getByRole('heading', { name: 'Before you download' }),
  ).toBeInViewport();
  await bar.getByRole('link', { name: 'What it does' }).click();
  await expect(page).toHaveURL(/\/#what$/);
  await expect(page.getByRole('heading', { name: AD })).toBeInViewport();
  await bar.getByRole('link', { name: 'Samples' }).click();
  await expect(page).toHaveURL(/\/samples$/);
  await expect(
    page
      .getByRole('navigation', { name: 'Sections' })
      .getByRole('link', { name: 'Samples' }),
  ).toHaveAttribute('aria-current', 'page');
});

test('the first screen’s See the samples leads to every sample', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'See the samples' }).first().click();
  await expect(page).toHaveURL(/\/samples$/);
  await expect(
    page.getByRole('heading', { level: 1, name: /^Samples/ }),
  ).toBeVisible();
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

test('the sitemap has the samples and no /desktop page, and llms.txt says the editor is the app', async ({
  request,
}) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).not.toContain('/desktop');
  expect(sitemap).toContain('<loc>https://photo.toollyst.com/samples</loc>');
  const llms = await (await request.get('/llms.txt')).text();
  expect(llms).toContain('The editor is the app for Mac and Windows.');
  expect(llms).toContain('https://photo.toollyst.com/samples)');
});

test('the first screen’s cover is asked for at once, and the other layers wait for it', async ({
  page,
}) => {
  const pictures = await holdPictures(page, 'album-cover');
  // Held, the picture keeps the page from loading: on once it is parsed.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Our images' server is connected to before any of them is asked for.
  await expect(
    page.locator('link[rel="preconnect"][href="https://cdn.jsdelivr.net"]'),
  ).toHaveCount(1);
  // The finished cover alone, not lazy, ahead of everything else.
  const stage = page.locator('[data-stack] img');
  await expect(stage).toHaveCount(1);
  await expect(stage).toHaveAttribute('src', /\/09\.webp$/);
  await expect(stage).toHaveAttribute('loading', 'eager');
  await expect(stage).toHaveAttribute('fetchpriority', 'high');
  await expect.poll(() => pictures.asked).toEqual(['09.webp']);
  // Once it is in: the photo as opened, and the layers' pictures.
  pictures.letGo();
  await expect.poll(() => pictures.asked).toContain('01.webp');
});

test('the cover builds itself layer by layer, until a layer is tapped', async ({
  page,
}) => {
  await page.goto('/');
  const stack = page.locator('[data-stack]');
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '09.webp', drawn: true }]);
  await expect(stack).toContainText('Layer 08 / 8');
  // On to the photo as opened, then the next.
  await expect(stack).toContainText('Layer 01 / 8', { timeout: 5000 });
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '01.webp', drawn: true }]);
  await expect(page.getByText(/^AI · /).filter({ visible: true })).toHaveCount(
    1,
  );
  // A tap holds the layer tapped.
  const layers = page.getByRole('group', { name: 'The layers' });
  const bold = layers.getByRole('button', { name: /^Bold type/ });
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await expect(stack).toContainText('Layer 06 / 8');
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '06.webp', drawn: true }]);
  await page.waitForTimeout(2500);
  await expect(stack).toContainText('Layer 06 / 8');
  await expectNoCutText(page);
});

test('a layer whose picture is still coming keeps the last one on screen', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const pictures = await holdPictures(page, 'album-cover');
  pictures.letGo('04.webp');
  await page.goto('/');
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '09.webp', drawn: true }]);
  const layers = page.getByRole('group', { name: 'The layers' });
  await layers.getByRole('button', { name: /^A printed backdrop/ }).click();
  // Its picture hasn't come: the one shown stays (drawn, never a blank frame).
  await expect.poll(() => pictures.asked).toContain('04.webp');
  const held = await storyPicture(page);
  expect(held).toEqual([{ file: '09.webp', drawn: true }]);
  // Once it comes, it shows.
  pictures.letGo();
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '04.webp', drawn: true }]);
  await expect(page.locator('[data-stack]')).toContainText('Layer 04 / 8');
});

test('with less motion, the cover stays finished until a layer is tapped', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect
    .poll(() => storyPicture(page))
    .toEqual([{ file: '09.webp', drawn: true }]);
  await page.waitForTimeout(2500);
  await expect(page.locator('[data-stack]')).toContainText('Layer 08 / 8');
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
  const links = wall.getByRole('link', { name: /^(?!See the samples)/ });
  await expect(links).toHaveCount(22);
  await expect(
    wall.getByText('22 samples · every step recorded'),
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
  const spot = await wall.locator('.site-wall-row a').evaluateAll((all) => {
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
    page.getByRole('heading', { level: 1, name: /, made by AI\.$/ }),
  ).toBeVisible();
});

for (const path of ['/', '/ko', '/samples'])
  test(`the bar and the page fit from the narrowest tablet up: ${path}`, async ({
    page,
  }) => {
    for (const width of [640, 700, 767, 768, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      const bar = page.getByRole('banner');
      const room = await bar.boundingBox();
      if (!room) throw new Error('no bar');
      for (const item of await bar
        .locator('a, button')
        .filter({ visible: true })
        .all()) {
        const box = await item.boundingBox();
        if (!box) throw new Error('no item');
        expect(box.x + box.width, `${path} at ${width}`).toBeLessThanOrEqual(
          room.x + room.width,
        );
      }
      // Nor does the page spill past the window there.
      await expectNoHorizontalOverflow(page);
    }
  });

for (const path of ['/', '/ko'])
  test(`the cover’s layers fit their tiles at every computer width: ${path}`, async ({
    page,
  }) => {
    for (const width of [1024, 1100, 1279, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const spill = await page
        .getByRole('group', { name: path === '/' ? 'The layers' : '레이어' })
        .getByRole('button')
        .evaluateAll((tiles) =>
          tiles
            .filter((tile) => tile.scrollWidth > tile.clientWidth)
            .map((tile) => tile.textContent),
        );
      expect(spill, `${path} at ${width}`).toEqual([]);
    }
  });

test('a sample’s before and after sweeps once when it comes into view, then rests', async ({
  page,
}) => {
  await page.goto('/');
  const split = page
    .getByRole('region', { name: AD })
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
    .getByRole('region', { name: AD })
    .getByRole('slider', { name: 'Before and after' });
  await split.scrollIntoViewIfNeeded();
  await expect(split).toHaveValue('52');
  await split.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(split).toHaveValue('50');
});

test('the brand sheet walks through its steps by the keys', async ({
  page,
}) => {
  await page.goto('/');
  const steps = page
    .getByRole('region', {
      name: 'Posters, logos and charts. Vector to the last point.',
    })
    .getByRole('slider', { name: 'Steps' });
  await steps.scrollIntoViewIfNeeded();
  await expect(steps).toHaveAttribute('aria-valuetext', /^Step 8 of 8: /);
  await steps.focus();
  await page.keyboard.press('Home');
  await expect(steps).toHaveAttribute('aria-valuetext', /^Step 1 of 8: /);
  await page.keyboard.press('ArrowRight');
  await expect(steps).toHaveAttribute('aria-valuetext', /^Step 2 of 8: /);
});

test('each sample compares whole pictures, in their own shape', async ({
  page,
}) => {
  await page.goto('/');
  // Photo: the plain bottle, then its ad.
  const photo = page.getByRole('region', { name: AD });
  await expect(
    photo.getByRole('img', { name: /, before$/ }).first(),
  ).toHaveAttribute('src', /product-ad\/before\.webp/);
  // Many photos: every shot, first on the table and then all matched.
  const many = page.getByRole('region', { name: MANY });
  await expect(many.getByRole('img', { name: /, before$/ })).toHaveAttribute(
    'src',
    /shop-listing\/01\.webp/,
  );
  await expect(many.getByRole('img', { name: /, after$/ })).toHaveAttribute(
    'src',
    /shop-listing\/09\.webp/,
  );
  for (const [chapter, ratio] of [
    [photo, 2160 / 1440],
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

test('the page follows the system’s theme', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    // The questions' paper as drawn, whatever notation the page gives it.
    const light = await page
      .getByRole('region', { name: 'Before you download' })
      .evaluate((element) => {
        let node: Element | null = element;
        let colour = 'rgba(0, 0, 0, 0)';
        while (node && colour === 'rgba(0, 0, 0, 0)') {
          colour = getComputedStyle(node).backgroundColor;
          node = node.parentElement;
        }
        const context = document.createElement('canvas').getContext('2d');
        if (!context) throw new Error('no canvas');
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        return (r + g + b) / 3 > 128;
      });
    expect(light, scheme).toBe(scheme === 'light');
  }
});
