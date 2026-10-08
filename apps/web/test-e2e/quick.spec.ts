import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import {
  cubeFile,
  expect,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  outputPixels,
  pasteFiles,
  photo,
  solidPhoto,
  stubCutoutModel,
  test,
  zipNames,
} from './fixtures';

test.use({ view: 'quick' });

const quick = (page: Page) => ({
  views: page.getByRole('group', { name: 'View' }),
  stage: page.getByRole('region', { name: 'Photo', exact: true }),
  recipes: page.getByRole('region', { name: 'Recipes' }),
  panel: page.getByRole('complementary', { name: 'Adjust' }),
  tray: page.getByRole('list', { name: 'Open photos' }),
});

const recipe = (page: Page, name: string) =>
  quick(page).recipes.getByRole('button', { name, exact: true });

test.describe('a first visit', () => {
  test.use({ view: null });

  test('opens Quick, and Pro is remembered after a switch', async ({
    page,
  }) => {
    await page.goto('/');
    const { views } = quick(page);
    await expect(views.getByRole('button', { name: 'Quick' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('region', { name: 'Layers' })).toBeHidden();

    await views.getByRole('button', { name: 'Pro' }).click();
    await expect(views.getByRole('button', { name: 'Pro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.reload();
    // From the first paint, before the app loads.
    await expect(page.locator('html')).toHaveAttribute('data-app-view', 'pro');
    await expect(views.getByRole('button', { name: 'Pro' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(
      page.getByRole('region', { name: 'Layers', exact: true }),
    ).toBeVisible();
  });
});

test('a recipe goes on every photo, and its pinned setting changes them all', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('one.png', 120, 80, [120, 120, 120]),
    solidPhoto('two.png', 120, 80, [120, 120, 120]),
  ]);
  const { panel, tray, stage } = quick(page);
  await expect(tray.getByRole('listitem')).toHaveCount(3);
  await expect(
    panel.getByRole('heading', { name: 'Pick a look' }),
  ).toBeVisible();

  await recipe(page, 'Golden Hour').click();
  await expect(recipe(page, 'Golden Hour')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    panel.getByRole('heading', { name: 'Golden Hour' }),
  ).toBeVisible();
  const warmth = panel.getByRole('spinbutton', { name: 'Warmth' });
  await expect(warmth).toHaveValue('35');
  await expect(panel.getByText('Cooler')).toBeVisible();

  // The other photo wears it too, with the same warmth.
  await tray.getByRole('button', { name: 'one.png', exact: true }).click();
  await expect(recipe(page, 'Golden Hour')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await warmth.fill('-60');
  await warmth.press('Tab');
  await tray.getByRole('button', { name: 'two.png', exact: true }).click();
  await expect(panel.getByRole('spinbutton', { name: 'Warmth' })).toHaveValue(
    '-60',
  );

  // Another recipe replaces it rather than stacking.
  await recipe(page, 'Teal & Orange').click();
  await expect(
    panel.getByRole('heading', { name: 'Teal & Orange' }),
  ).toBeVisible();
  await expect(panel.getByText('1 layer', { exact: true })).toBeHidden();
  await expect(panel.getByText('2 layers', { exact: true })).toBeVisible();

  await recipe(page, 'Original').click();
  await expect(
    panel.getByRole('heading', { name: 'Pick a look' }),
  ).toBeVisible();
  await expect(
    stage.getByRole('img', { name: 'two.png, original' }),
  ).toBeVisible();
});

test('photos opened later get the recipe as it is set', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('first.png', 160, 100)]);
  const { panel, tray } = quick(page);
  await recipe(page, 'Golden Hour').click();
  const warmth = panel.getByRole('spinbutton', { name: 'Warmth' });
  await warmth.fill('80');
  await warmth.press('Tab');

  await openWithPicker(
    page,
    [photo('later.png', 160, 100)],
    tray.getByRole('button', { name: 'Add photos' }),
  );
  await expect(
    tray.getByRole('button', { name: 'later.png', exact: true }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(
    panel.getByRole('heading', { name: 'Golden Hour' }),
  ).toBeVisible();
  await expect(panel.getByRole('spinbutton', { name: 'Warmth' })).toHaveValue(
    '80',
  );
});

/**
 * Mean RGB of `size`×`size` patches of the picture on Quick's stage (the
 * canvas of the worker's pixels, or the source photo), at fractions of its
 * width and height, once it is computed and drawn.
 */
async function stagePatches(
  page: Page,
  points: [number, number][],
  size = 1,
): Promise<number[][]> {
  const { stage } = quick(page);
  await expect(stage.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  const read = () =>
    stage
      .getByRole('img')
      .first()
      .evaluate(
        async (element: HTMLImageElement | HTMLCanvasElement, args) => {
          let source: HTMLCanvasElement | OffscreenCanvas;
          if (element instanceof HTMLCanvasElement) {
            source = element;
          } else {
            const bitmap = await createImageBitmap(
              await (await fetch(element.src)).blob(),
            );
            source = new OffscreenCanvas(bitmap.width, bitmap.height);
            source.getContext('2d')?.drawImage(bitmap, 0, 0);
          }
          const context = source.getContext('2d') as
            | CanvasRenderingContext2D
            | OffscreenCanvasRenderingContext2D
            | null;
          if (!context) throw new Error('no canvas');
          return args.points.map(([x, y]) => {
            const { data } = context.getImageData(
              Math.floor(source.width * x),
              Math.floor(source.height * y),
              args.size,
              args.size,
            );
            const sum = [0, 0, 0, 0];
            for (let i = 0; i < data.length; i++) sum[i % 4] += data[i];
            const n = data.length / 4;
            return sum.map((v) => Math.round(v / n));
          });
        },
        { points, size },
      );
  // Drawn (not see-through) and the same twice in a row: settled.
  let last = '';
  let patches: number[][] = [];
  await expect
    .poll(
      async () => {
        patches = await read();
        const now = JSON.stringify(patches);
        const settled = now === last && patches.every((rgba) => rgba[3] > 0);
        last = now;
        return settled;
      },
      { timeout: 20_000, intervals: [100] },
    )
    .toBe(true);
  return patches.map((rgba) => rgba.slice(0, 3));
}

/** The middle pixel of the picture on Quick's stage, once it is computed. */
const stagePixel = async (page: Page) =>
  (await stagePatches(page, [[0.5, 0.5]]))[0];

test('Strength dials a look down, on every photo', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('one.png', 120, 80, [110, 110, 110]),
    solidPhoto('two.png', 120, 80, [110, 110, 110]),
  ]);
  const { panel, tray, stage } = quick(page);
  await recipe(page, 'Golden Hour').click();
  const strength = panel.getByRole('spinbutton', { name: 'Strength' });
  await expect(strength).toHaveValue('100');
  await expect(panel.getByText('Subtle')).toBeVisible();
  await expect(stage.getByRole('img', { name: /Golden Hour/ })).toBeVisible();
  const full = await stagePixel(page);
  expect(full).not.toEqual([110, 110, 110]);

  await strength.fill('0');
  await strength.press('Tab');
  await expect
    .poll(() => stagePixel(page), { timeout: 20_000 })
    .toEqual([110, 110, 110]);

  // Half way: every channel between the original and the full look.
  await strength.fill('50');
  await strength.press('Tab');
  await expect
    .poll(async () => {
      const half = await stagePixel(page);
      const between = half.every(
        (value, i) =>
          value >= Math.min(110, full[i]) && value <= Math.max(110, full[i]),
      );
      return between && half.some((value, i) => value !== full[i]);
    })
    .toBe(true);

  // The other photo wears it at the same strength.
  await tray.getByRole('button', { name: 'one.png', exact: true }).click();
  await expect(panel.getByRole('spinbutton', { name: 'Strength' })).toHaveValue(
    '50',
  );

  // Recipes that crop or add text have no Strength.
  await recipe(page, 'Caption Bar').click();
  await expect(
    panel.getByRole('heading', { name: 'Caption Bar' }),
  ).toBeVisible();
  await expect(panel.getByRole('spinbutton', { name: 'Strength' })).toHaveCount(
    0,
  );
});

test('Reset all puts the recipe back as it comes, on every photo', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    photo('one.png', 120, 80),
    photo('two.png', 120, 80),
  ]);
  const { panel, tray } = quick(page);
  await recipe(page, 'Golden Hour').click();
  const reset = panel.getByRole('button', { name: 'Reset all' });
  const warmth = panel.getByRole('spinbutton', { name: 'Warmth' });
  await expect(warmth).toHaveValue('35');
  await expect(reset).toBeHidden();
  const settings = await warmth.boundingBox();

  await warmth.fill('-50');
  await warmth.press('Tab');
  await expect(reset).toBeVisible();
  // Showing it moves nothing.
  expect(await warmth.boundingBox()).toEqual(settings);
  const strength = panel.getByRole('spinbutton', { name: 'Strength' });
  await strength.fill('40');
  await strength.press('Tab');

  await reset.click();
  await expect(warmth).toHaveValue('35');
  await expect(strength).toHaveValue('100');
  await expect(reset).toBeHidden();
  await tray.getByRole('button', { name: 'one.png', exact: true }).click();
  await expect(panel.getByRole('spinbutton', { name: 'Warmth' })).toHaveValue(
    '35',
  );
  await expect(panel.getByRole('button', { name: 'Reset all' })).toBeHidden();
});

test('holding Compare shows the photo before the recipe', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 160, 100)]);
  const { stage } = quick(page);
  const compare = stage.getByRole('button', { name: 'Hold to compare' });
  await expect(compare).toBeDisabled();
  await recipe(page, 'Golden Hour').click();
  const edited = stage.getByRole('img', { name: 'photo.png, Golden Hour' });
  const before = stage.getByRole('img', { name: 'photo.png, before' });
  await expect(edited).toBeVisible();

  await compare.hover();
  await page.mouse.down();
  await expect(before).toBeVisible();
  await expect(stage.getByText('Before', { exact: true })).toBeVisible();
  // Let go off the button: the edit still comes back.
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(edited).toBeVisible();

  await compare.focus();
  await page.keyboard.down('Space');
  await expect(before).toBeVisible();
  await page.keyboard.up('Space');
  await expect(edited).toBeVisible();
});

test('← and → put on the next recipe in the reel', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 160, 100)]);
  const { recipes, panel } = quick(page);
  const cards = recipes.getByRole('listitem').getByRole('button');
  const names = await cards.allTextContents();

  await recipes.getByRole('button', { name: 'Original', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(recipe(page, names[1])).toHaveAttribute('aria-pressed', 'true');
  await expect(recipe(page, names[1])).toBeFocused();
  await expect(panel.getByRole('heading', { name: names[1] })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(recipe(page, names[2])).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(recipe(page, 'Original')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    panel.getByRole('heading', { name: 'Pick a look' }),
  ).toBeVisible();

  // One tab stop: the worn card.
  await recipe(page, names[3]).click();
  await expect(cards.and(page.locator('[tabindex="0"]'))).toHaveText([
    names[3],
  ]);
});

test.describe('a tool page', () => {
  test('opens the photo in Quick, with the inputs of the tool', async ({
    page,
  }) => {
    await page.goto('/tools/highlights-shadows');
    await openWithPicker(page, [photo('backlit.png', 200, 150)]);
    const { panel, stage, views } = quick(page);
    await expect(views.getByRole('button', { name: 'Quick' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(stage).toBeVisible();
    await expect(
      panel.getByRole('heading', { name: 'Highlights & Shadows' }),
    ).toBeVisible();
    for (const [name, value] of [
      ['Highlights', '-40'],
      ['Shadows', '40'],
      ['Whites', '0'],
      ['Blacks', '0'],
    ]) {
      await expect(panel.getByRole('spinbutton', { name })).toHaveValue(value);
    }
    await expect(panel.getByText('1 layer', { exact: true })).toBeVisible();

    // It stays in the reel while another look is tried, to come back to.
    const tool = recipe(page, 'Highlights & Shadows');
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
    await recipe(page, 'Golden Hour').click();
    await expect(
      panel.getByRole('heading', { name: 'Golden Hour' }),
    ).toBeVisible();
    await expect(tool).toHaveAttribute('aria-pressed', 'false');
    await tool.click();
    await expect(
      panel.getByRole('heading', { name: 'Highlights & Shadows' }),
    ).toBeVisible();
    await expect(panel.getByText('1 layer', { exact: true })).toBeVisible();
  });

  test('shows the inputs of the tool, not its whole form', async ({ page }) => {
    await page.goto('/tools/adjust-colors');
    await openWithPicker(page, [photo('photo.png', 200, 150)]);
    const { panel } = quick(page);
    for (const name of ['Brightness', 'Contrast', 'Saturation', 'Warmth']) {
      await expect(panel.getByRole('spinbutton', { name })).toBeVisible();
    }
    // The rest is in Pro; the sliders are the tool's own strength.
    for (const name of ['Exposure', 'Tint', 'Strength']) {
      await expect(panel.getByRole('spinbutton', { name })).toHaveCount(0);
    }
  });

  test('gives the tool to photos added later, as it is set', async ({
    page,
  }) => {
    await page.goto('/tools/highlights-shadows');
    await openWithPicker(page, [photo('first.png', 160, 100)]);
    const { panel, tray } = quick(page);
    const shadows = panel.getByRole('spinbutton', { name: 'Shadows' });
    await shadows.fill('75');
    await shadows.press('Tab');

    await openWithPicker(
      page,
      [photo('later.png', 160, 100)],
      tray.getByRole('button', { name: 'Add photos' }),
    );
    await expect(
      tray.getByRole('button', { name: 'later.png', exact: true }),
    ).toHaveAttribute('aria-current', 'true');
    await expect(
      panel.getByRole('spinbutton', { name: 'Shadows' }),
    ).toHaveValue('75');
  });

  test('a tool that combines photos makes one result from them all', async ({
    page,
  }) => {
    await page.goto('/tools/collage');
    await openWithPicker(page, [
      photo('a.png', 120, 80),
      photo('b.png', 120, 80),
    ]);
    const { panel, tray } = quick(page);
    await expect(
      panel.getByRole('heading', { name: 'Photo Collage' }),
    ).toBeVisible();
    await expect(
      tray.getByRole('button', { name: 'a.png', exact: true }),
    ).toHaveAttribute('aria-current', 'true');

    // The other photo is a spot in the collage, not a collage of its own.
    await tray.getByRole('button', { name: 'b.png', exact: true }).click();
    await expect(
      panel.getByRole('heading', { name: 'Pick a look' }),
    ).toBeVisible();
    await expect(recipe(page, 'Photo Collage')).toHaveCount(0);
  });

  test('every tool page opens in Quick with its settings', async ({
    page,
    request,
  }) => {
    test.setTimeout(300_000);
    await stubCutoutModel(page);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    // Each tool once: the Korean page's address ends in the same path.
    const paths = [
      ...new Set(
        [...sitemap.matchAll(/<loc>[^<]*?(\/tools\/[^<]+)<\/loc>/g)].map(
          (match) => match[1],
        ),
      ),
    ];
    expect(paths.length).toBeGreaterThan(40);
    const { panel } = quick(page);
    for (const path of paths) {
      await page.goto(path);
      await openWithPicker(page, [photo('photo.png', 200, 150)]);
      await expect(panel.getByRole('heading').first(), path).not.toHaveText(
        'Pick a look',
      );
      await expect(
        panel
          .getByRole('slider')
          .or(panel.getByRole('textbox'))
          .or(panel.getByRole('combobox'))
          .or(panel.getByRole('radio'))
          .or(panel.getByRole('spinbutton'))
          .or(panel.getByRole('switch'))
          .or(panel.getByRole('checkbox'))
          .or(panel.getByText('Nothing to adjust. It applies as it is.'))
          .or(panel.getByText(/^Drag the (frame|box) on the photo\.$/))
          .or(panel.getByRole('group', { name: /^RGB curve$/ }))
          .or(panel.getByRole('button', { name: /\.cube file$/ }))
          .first(),
        path,
      ).toBeVisible();
    }
  });

  test.describe('in Pro', () => {
    test.use({ view: 'pro' });

    test('stays in Pro, with the tool as a step', async ({ page }) => {
      await page.goto('/tools/highlights-shadows');
      await openWithPicker(page, [photo('photo.png', 160, 100)]);
      await expect(
        quick(page).views.getByRole('button', { name: 'Pro' }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(
        page.getByRole('region', { name: 'Properties', exact: true }),
      ).toContainText('Highlights & Shadows settings');
    });
  });
});

test('every recipe shows the settings it pins', async ({ page }) => {
  test.setTimeout(120_000);
  await stubCutoutModel(page);
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 200, 150)]);
  const { panel, recipes } = quick(page);
  const names = await recipes
    .getByRole('listitem')
    .getByRole('button')
    .allTextContents();
  expect(names.length).toBeGreaterThan(20);
  for (const name of names.slice(1)) {
    await recipe(page, name).click();
    await expect(
      panel.getByRole('heading', { name, exact: true }),
    ).toBeVisible();
    // A slider, a box or a color: something to set, or a note that there is nothing.
    await expect(
      panel
        .getByRole('slider')
        .or(panel.getByRole('textbox'))
        .or(panel.getByRole('combobox'))
        .or(panel.getByRole('radio'))
        .or(panel.getByRole('spinbutton'))
        .or(panel.getByText('Nothing to adjust. It applies as it is.'))
        .or(panel.getByText(/^Drag the (frame|box) on the photo\.$/))
        .first(),
    ).toBeVisible();
  }
});

test('Download saves one photo, or every photo in one ZIP', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('one.png', 120, 80)]);
  const { panel } = quick(page);
  const [single] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download', exact: true }).click(),
  ]);
  expect(single.suggestedFilename()).toMatch(/^one/);

  await openWithPicker(
    page,
    [photo('two.png', 120, 80)],
    quick(page).tray.getByRole('button', { name: 'Add photos' }),
  );
  await recipe(page, 'Golden Hour').click();
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download 2 photos' }).click(),
  ]);
  expect(zip.suggestedFilename()).toBe('photos.zip');
  expect(zipNames(await readFile(await zip.path()))).toHaveLength(2);
});

test('Save for makes the file for where it is going', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('big.png', 2000, 1500)]);
  const { panel } = quick(page);
  const saveFor = panel.getByRole('group', { name: 'Save for' });
  const line = panel.getByText(/ · (PNG|JPEG)$/);
  await expect(line).toHaveText('2000×1500 · PNG');

  const sizeOf = async (path: string) => {
    const data = (await readFile(path)).toString('base64');
    return page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      return [bitmap.width, bitmap.height];
    }, data);
  };

  for (const [option, size, name, dims] of [
    ['Instagram', '1080×810 · JPEG', /\.jpg$/, [1080, 810]],
    ['Small', '1280×960 · JPEG', /\.jpg$/, [1280, 960]],
    ['Original', '2000×1500 · PNG', /\.png$/, [2000, 1500]],
  ] as const) {
    await saveFor
      .getByRole('button', { name: new RegExp(`^${option}`) })
      .click();
    await expect(line).toHaveText(size);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name: 'Download', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(name);
    expect(await sizeOf(await download.path())).toEqual(dims);
  }

  // Every photo in the ZIP is made for it too.
  await openWithPicker(
    page,
    [photo('two.png', 600, 400)],
    quick(page).tray.getByRole('button', { name: 'Add photos' }),
  );
  await saveFor.getByRole('button', { name: /^Small/ }).click();
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download 2 photos' }).click(),
  ]);
  expect(zipNames(await readFile(await zip.path()))).toEqual([
    'big.jpg',
    'two.jpg',
  ]);
});

test('Save for only sizes the file a recipe chose, and never enlarges', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('big.png', 2000, 1500)]);
  const { panel } = quick(page);
  const saveFor = (option: string) =>
    panel
      .getByRole('group', { name: 'Save for' })
      .getByRole('button', { name: new RegExp(`^${option}`) })
      .click();
  const line = panel.getByText(/ · (PNG|JPEG|WebP)$/);
  // Each file is a 2000×1500 photo encoded again: slow on a busy machine.
  const made = { timeout: 20_000 };

  // Web Ready saves a WebP; made for Instagram, it is still one.
  await recipe(page, 'Web Ready').click();
  await expect(line).toHaveText('1920×1440 · WebP', made);
  await saveFor('Instagram');
  await expect(line).toHaveText('1080×810 · WebP', made);
  await saveFor('Small');
  await expect(line).toHaveText('1280×960 · WebP', made);

  // A round profile picture keeps its see-through corners, and at 800 px
  // it is already small enough: it is not blown up to 1080.
  await recipe(page, 'Profile Picture').click();
  await saveFor('Instagram');
  await expect(line).toHaveText('800×800 · PNG', made);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);
});

test('Save for is remembered, and the Adjust chip is for phones only', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('one.png', 300, 200)]);
  const { panel, stage } = quick(page);
  await recipe(page, 'Golden Hour').click();
  await expect(stage.getByRole('button', { name: 'Adjust' })).toBeHidden();
  const small = panel
    .getByRole('group', { name: 'Save for' })
    .getByRole('button', { name: /^Small/ });
  await small.click();

  await page.reload();
  await openWithPicker(page, [photo('two.png', 300, 200)]);
  await expect(
    quick(page)
      .panel.getByRole('group', { name: 'Save for' })
      .getByRole('button', { name: /^Small/ }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('a pinned setting shows under its own name and changes the photo', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('plain.png', 400, 300, [30, 30, 30])]);
  const { panel } = quick(page);
  await recipe(page, 'Caption Bar').click();
  await expect(panel.getByRole('textbox', { name: 'Caption' })).toHaveValue(
    'Sunset at the lake',
  );
  // The band darkens the bottom; clearing it to 0% leaves the photo.
  const band = panel.getByRole('spinbutton', { name: 'Band' });
  await band.fill('0');
  await band.press('Tab');
  await quick(page).views.getByRole('button', { name: 'Pro' }).click();
  await page
    .getByRole('region', { name: 'Layers', exact: true })
    .getByRole('button', { name: /^Output/ })
    .click();
  const [bottomLeft] = await outputPixels(page, [[0.02, 0.97]]);
  expect(bottomLeft).toEqual([30, 30, 30]);
});

test('Dark corners at None leaves no dark corners', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('gray.png', 400, 400, [150, 150, 150]),
  ]);
  const { panel, stage } = quick(page);
  await recipe(page, 'Vintage Memory').click();
  const corners = panel.getByRole('spinbutton', { name: 'Dark corners' });
  await expect(corners).toHaveValue('35');
  await corners.fill('0');
  await corners.press('Tab');
  await expect(stage.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  // Grain makes single pixels noisy: compare the mean of a patch.
  const [[, corner], [, middle]] = await stagePatches(
    page,
    [
      [0.08, 0.06],
      [0.48, 0.38],
    ],
    9,
  );
  expect(Math.abs(corner - middle)).toBeLessThan(6);
});

test('clicking the text on the photo goes to the box that changes it', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('plain.png', 400, 300, [90, 90, 90])]);
  const { panel, stage } = quick(page);
  const hint = stage.getByText('the text to change it');
  await recipe(page, 'Golden Hour').click();
  await expect(
    panel.getByRole('heading', { name: 'Golden Hour' }),
  ).toBeVisible();
  await expect(hint).toBeHidden();

  await recipe(page, 'Caption Bar').click();
  await expect(hint).toBeVisible();
  const caption = panel.getByRole('textbox', { name: 'Caption' });
  await expect(caption).not.toBeFocused();
  const image = stage.getByRole('img', { name: 'plain.png, Caption Bar' });
  await expect(image).toBeVisible();
  // The stage swaps its picture as the new frame is drawn: read its box
  // until it is there.
  let box = { x: 0, y: 0, width: 0, height: 0 };
  await expect(async () => {
    const found = await image.boundingBox();
    if (!found) throw new Error('no image');
    box = found;
  }).toPass();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.9);
  await expect(stage.getByText('Caption', { exact: true })).toBeVisible();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.9);
  await expect(caption).toBeFocused();
  await page.keyboard.type('Hello there');
  await expect(caption).toHaveValue('Hello there');
});

test('a sample opens wearing its recipe, ready to change', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'See samples' }).click();
  await page.getByRole('button', { name: 'Page image', exact: true }).click();
  const { panel } = quick(page);
  await expect(panel.getByRole('heading', { name: 'Web Ready' })).toBeVisible();
  await expect(recipe(page, 'Web Ready')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Another look replaces it rather than stacking on it.
  await recipe(page, 'Golden Hour').click();
  await expect(panel.getByText('2 layers', { exact: true })).toBeVisible();
});

test('a pasted .cube LUT goes on every photo as a recipe', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('one.png', 120, 80, [200, 100, 40]),
    solidPhoto('two.png', 120, 80, [200, 100, 40]),
  ]);
  await pasteFiles(page, [cubeFile()]);
  const { panel, tray } = quick(page);
  await expect(panel.getByRole('heading', { name: 'Apply LUT' })).toBeVisible();
  await expect(panel.getByText('Invert', { exact: true })).toBeVisible();
  await expect(recipe(page, 'Apply LUT')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await tray.getByRole('button', { name: 'one.png', exact: true }).click();
  await expect(panel.getByText('Invert', { exact: true })).toBeVisible();
  expect(await stagePixel(page)).toEqual([55, 155, 215]);
});

test('long names never push Quick sideways', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo(`${LONG_NAME}.png`, 200, 120)]);
  await recipe(page, 'Moody Black & White').click();
  await expectNoHorizontalOverflow(page);
});

test.describe('from Pro', () => {
  test.use({ view: 'pro' });

  test('pinned settings become the ones a saved recipe shows in Quick', async ({
    page,
  }) => {
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 200, 150)]);
    const tools = page.getByRole('region', { name: 'Tools', exact: true });
    const settings = page.getByRole('region', {
      name: 'Properties',
      exact: true,
    });
    await tools.getByRole('button', { name: 'Adjust Light & Color' }).click();

    const pin = settings.getByRole('button', {
      name: 'Pin Temperature to Quick',
    });
    await pin.click();
    await expect(
      settings.getByRole('button', { name: 'Unpin Temperature from Quick' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await settings
      .getByRole('textbox', { name: 'Temperature name in Quick' })
      .fill('Warmth');

    await page
      .getByRole('region', { name: 'Layers', exact: true })
      .getByRole('button', { name: 'Save as recipe' })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('region', { name: 'Shown in Quick' }),
    ).toContainText('Warmth');
    await dialog.getByRole('textbox', { name: 'Recipe name' }).fill('Warm it');
    await dialog.getByRole('button', { name: 'Save recipe' }).click();

    await quick(page).views.getByRole('button', { name: 'Quick' }).click();
    const { recipes, panel } = quick(page);
    await recipes.getByRole('button', { name: /^Mine/ }).click();
    await recipe(page, 'Warm it').click();
    await expect(panel.getByRole('heading', { name: 'Warm it' })).toBeVisible();
    // Your own recipe can go to someone else as a link.
    await expect(
      panel.getByRole('button', { name: 'Copy a link to this recipe' }),
    ).toBeVisible();
    await expect(
      panel.getByRole('spinbutton', { name: 'Warmth' }),
    ).toBeVisible();
    await expect(
      panel.getByRole('spinbutton', { name: 'Exposure' }),
    ).toHaveCount(0);
  });
});

test.describe('a place on the photo', () => {
  const frameOn = (page: Page) =>
    quick(page).stage.getByRole('button', { name: /Arrow keys move it/ });

  /** Where the frame or box sits on the picture, as parts of its size. */
  async function placeOf(page: Page) {
    const picture = quick(page).stage.getByRole('img').first();
    // Both on screen, e.g. after another photo was picked.
    // Read together, again until both are there: the stage swaps its
    // picture as a new frame is drawn, so a box seen once can be gone next.
    let place = { x: 0, width: 0 };
    await expect(async () => {
      const image = await picture.boundingBox();
      const frame = await frameOn(page).boundingBox();
      if (!image || !frame) throw new Error('no frame');
      place = {
        x: (frame.x - image.x) / image.width,
        width: frame.width / image.width,
      };
    }).toPass();
    return place;
  }

  test('a crop is framed by dragging on the photo, not by numbers', async ({
    page,
  }) => {
    await page.goto('/tools/crop-image');
    await openWithPicker(page, [photo('wide.png', 200, 100)]);
    const { panel } = quick(page);
    await expect(panel.getByText('Drag the frame on the photo.')).toBeVisible();
    await expect(panel.getByRole('spinbutton')).toHaveCount(0);
    const line = panel.getByText(/ · (PNG|JPEG|WebP)$/);
    await expect(line).toHaveText(/^200×100 /);

    // The frame stays on the whole photo while the crop changes.
    await frameOn(page).press('Shift+Alt+ArrowLeft');
    await expect(line).toHaveText(/^180×100 /);
    await expect(frameOn(page)).toBeVisible();
    expect((await placeOf(page)).width).toBeCloseTo(0.9, 1);
  });

  test('each photo keeps its own frame when another setting changes', async ({
    page,
  }) => {
    await page.goto('/tools/blur-face');
    await openWithPicker(page, [
      photo('one.png', 200, 150),
      photo('two.png', 200, 150),
    ]);
    const { panel, tray } = quick(page);
    await tray.getByRole('button', { name: 'one.png', exact: true }).click();
    await expect(panel.getByText('Drag the frame on the photo.')).toBeVisible();
    const start = await placeOf(page);
    await frameOn(page).press('Shift+ArrowRight');
    await expect
      .poll(async () => (await placeOf(page)).x)
      .toBeCloseTo(start.x + 0.1, 2);

    const strength = panel.getByRole('spinbutton', { name: 'Strength' });
    await strength.fill('8');
    await strength.press('Tab');
    await tray.getByRole('button', { name: 'two.png', exact: true }).click();
    await expect(strength).toHaveValue('8');
    expect((await placeOf(page)).x).toBeCloseTo(start.x, 2);
    await tray.getByRole('button', { name: 'one.png', exact: true }).click();
    expect((await placeOf(page)).x).toBeCloseTo(start.x + 0.1, 2);
  });

  test('text in a fixed spot is placed anywhere once its box moves', async ({
    page,
  }) => {
    await page.goto('/tools/add-text');
    await openWithPicker(page, [photo('photo.png', 300, 200)]);
    const { panel } = quick(page);
    await expect(panel.getByText('Drag the box on the photo.')).toBeVisible();
    const position = panel.getByRole('combobox', { name: 'Position' });
    await expect(position).toHaveValue('bottom');
    const before = await placeOf(page);

    await frameOn(page).press('Shift+ArrowLeft');
    await expect(position).toHaveValue('free');
    await expect
      .poll(async () => (await placeOf(page)).x)
      .toBeLessThan(before.x - 0.05);
    // It moved from where it was drawn, not from the middle.
    expect((await placeOf(page)).width).toBeCloseTo(before.width, 1);
  });

  test('a recipe that pins a box lets you drag it', async ({ page }) => {
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 300, 200)]);
    const { panel } = quick(page);
    await recipe(page, 'Cover Title').click();
    await expect(panel.getByRole('textbox', { name: 'Title' })).toBeVisible();
    await expect(panel.getByText('Drag the box on the photo.')).toBeVisible();
    const before = await placeOf(page);
    await frameOn(page).press('Shift+ArrowRight');
    await expect
      .poll(async () => (await placeOf(page)).x)
      .toBeGreaterThan(before.x + 0.05);
  });
});

test('Quick moves between Start, Samples and your photos', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Quick' });
  const start = nav.getByRole('tab', { name: 'Start' });
  const samples = nav.getByRole('tab', { name: 'Samples' });
  await page.goto('/');
  await expect(start).toHaveAttribute('aria-selected', 'true');
  // Nothing open yet: no photos to go back to.
  await expect(nav.getByRole('tab', { name: /^Your photo/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'See samples' }).click();
  await expect(samples).toHaveAttribute('aria-selected', 'true');
  await start.click();
  await expect(start).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'See samples' })).toBeVisible();

  await openWithPicker(page, [photo('a.png'), photo('b.png')]);
  const mine = nav.getByRole('tab', { name: 'Your photos (2)' });
  await expect(mine).toHaveAttribute('aria-selected', 'true');
  await expect(quick(page).stage).toBeVisible();

  await start.click();
  await expect(quick(page).stage).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'See samples' })).toBeVisible();
  await samples.click();
  await expect(samples).toHaveAttribute('aria-selected', 'true');
  await mine.click();
  await expect(quick(page).stage).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('a recipe made of layers goes on every photo, and its pins change them all', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('one.png', 300, 200, [90, 90, 90]),
    solidPhoto('two.png', 300, 200, [90, 90, 90]),
  ]);
  const { panel, tray, recipes } = quick(page);
  await recipes.getByRole('button', { name: /^Text/ }).first().click();
  await recipe(page, 'Shop Promo').click();
  await expect(
    panel.getByRole('heading', { name: 'Shop Promo' }),
  ).toBeVisible();
  const price = panel.getByRole('textbox', { name: 'Price' });
  await expect(price).toHaveValue('$29');
  await price.fill('$15');
  await tray.getByRole('button', { name: 'one.png', exact: true }).click();
  await expect(panel.getByRole('textbox', { name: 'Price' })).toHaveValue(
    '$15',
  );

  // A photo opened later gets the layers as they are set.
  await openWithPicker(
    page,
    [solidPhoto('later.png', 300, 200, [90, 90, 90])],
    tray.getByRole('button', { name: 'Add photos' }),
  );
  await expect(panel.getByRole('textbox', { name: 'Price' })).toHaveValue(
    '$15',
  );
  // In Pro, they are layers in the recipe.
  await quick(page).views.getByRole('button', { name: 'Pro' }).click();
  const rows = page
    .getByRole('region', { name: 'Layers', exact: true })
    .getByRole('listitem');
  await expect(rows.first()).toContainText('Shop PromoRecipe · 3 layers');
});

test('a photo opened later gets the very same layers, not a second date', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('first.png', 300, 200)]);
  const { tray } = quick(page);
  await recipe(page, 'Y2K Story').click();
  await openWithPicker(
    page,
    [photo('later.png', 300, 200)],
    tray.getByRole('button', { name: 'Add photos' }),
  );
  await quick(page).views.getByRole('button', { name: 'Pro' }).click();
  const rows = page
    .getByRole('region', { name: 'Layers', exact: true })
    .getByRole('listitem');
  await page
    .getByRole('region', { name: 'Layers', exact: true })
    .getByRole('button', { name: 'Show the layers in Y2K Story' })
    .click();
  const later = await rows.allInnerTexts();
  await page.getByRole('tab', { name: 'first.png' }).click();
  await page
    .getByRole('region', { name: 'Layers', exact: true })
    .getByRole('button', { name: 'Show the layers in Y2K Story' })
    .click();
  expect(await rows.allInnerTexts()).toHaveLength(later.length);
});
