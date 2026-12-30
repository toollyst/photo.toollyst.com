import type { Locator, Page } from '@playwright/test';

import {
  addByTyping,
  openAdd,
  SEEN,
  scene,
  steps,
  tilePictures,
  tilesAsked,
  toolIds,
  VARIED,
  watchTiles,
} from './add-sheet';
import {
  call,
  newCanvas,
  openImage,
  photos,
  standInLibRaw,
} from './engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  layoutChanges,
  measureLayout,
  openWithPicker,
  photo,
  settle,
  stubDenoiseModel,
  test,
  ui,
  wrappedLabels,
} from './fixtures';

/*
 * The Add sheet with every layer that is laid over a photo: found by typing
 * or in tabs, each adjustment and effect drawn small on its tile, put right
 * over what is selected with its values in reach.
 */

/**
 * The tiles that keep an icon: nothing true can be shown before they are
 * set, or drawing them would download a model.
 */
const ICONS = [
  'Colorize',
  'AI noise reduction',
  'LUT',
  'Camera RAW',
  'Blur by depth',
];

/** What each blur starts with here: its way, and what hardly shows as the layer starts it. */
const BLURS: Record<string, object> = {
  'Tilt-shift': { method: 'tilt-shift' },
  'Iris blur': { method: 'iris' },
  'Field blur': { method: 'field' },
  'Motion blur': { method: 'motion', distance: 6 },
  'Path blur': { method: 'path', distance: 6 },
  'Spin blur': { method: 'spin' },
  'Zoom blur': { method: 'zoom' },
  'Lens blur': { method: 'lens' },
  'Box blur': { method: 'box' },
  'Average color': { method: 'average' },
  'Surface blur': { method: 'surface', radius: 3 },
  'Smart blur': { method: 'smart', radius: 3 },
};

type Box = { x: number; y: number; width: number; height: number };

const search = (sheet: Locator) => sheet.getByRole('combobox');
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });

for (const ratio of [1, 2]) {
  test.describe(`at ${ratio} device pixels a pixel`, () => {
    test.use({ deviceScaleFactor: ratio });

    test('every adjustment and effect shows on its tile what it does, alone or with another photo open', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await watchTiles(page);
      await page.goto('/');
      await openWithPicker(page, [scene()]);
      for (const alone of [true, false]) {
        if (!alone) {
          // Another picture: Match color takes its colors.
          const [{ photoId }] = await photos(page);
          await openImage(page, photo('other.png', 640, 400));
          await call(page, 'show', { what: 'photo', photoId });
          await idle(page);
        }
        const sheet = await openAdd(page);
        for (const tab of ['Adjustments', 'Effects']) {
          await sheet.getByRole('tab', { name: tab }).click();
          const { shown, plain } = await tilePictures(page, ICONS);
          expect(plain.filter((name) => !ICONS.includes(name))).toEqual([]);
          for (const { name, apart, varied, picture, box } of shown) {
            expect(apart, `${tab} › ${name}`).toBeGreaterThanOrEqual(SEEN);
            // One color is what it makes of a photo.
            if (name !== 'Average color') {
              expect(varied, `${tab} › ${name}`).toBeGreaterThanOrEqual(VARIED);
            }
            // Shown pixel for pixel, never scaled down again.
            expect(picture[0], name).toBeLessThanOrEqual(box[0]);
            expect(box[0] - picture[0], name).toBeLessThan(1);
            expect(picture[1], name).toBe(box[1]);
          }
        }
        await page.keyboard.press('Escape');
      }
    });
  });
}

test.describe('over a photo', () => {
  test.beforeEach(async ({ page }) => {
    // Every tile is added below; two run their model.
    await stubDenoiseModel(page, { also: ['colorize'] });
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 640, 400)]);
  });

  test('every tile that is on adds its one layer as the menu starts it, and one undo takes it back', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    // The filters are filters.spec.ts's.
    for (const [tab, least] of [
      ['Adjustments', 28],
      ['Effects', 20],
    ] as const) {
      let sheet = await openAdd(page);
      await sheet.getByRole('tab', { name: tab }).click();
      const names = await page
        .locator('[data-tiles] button:not([aria-disabled])')
        .allInnerTexts();
      expect(names.length).toBeGreaterThanOrEqual(least);
      await page.keyboard.press('Escape');
      for (const name of names) {
        // Its model is asked for first (blur-focus.spec.ts).
        if (name === 'Blur by depth') continue;
        sheet = await openAdd(page);
        await sheet.getByRole('tab', { name: tab }).click();
        await sheet.getByRole('button', { name, exact: true }).click();
        await expect(sheet).toBeHidden();
        if (name === 'LUT') {
          // They open to pick one from; its layer comes with it (lut.spec.ts).
          await expect(ui(page).column.getByRole('grid')).toBeVisible();
          expect(await toolIds(page)).toEqual([]);
          await page.keyboard.press('Escape');
          continue;
        }
        // One with a model looks whether that is here first.
        await expect.poll(() => toolIds(page), name).toHaveLength(1);
        const added = await steps(page);
        // Never the values its small picture was drawn with. Alone, Match
        // color takes the cast off.
        const started = {
          Levels: { auto: false },
          'Match color': { neutralize: true },
          'AI noise reduction': { strength: 70 },
          'High pass': { blend: 'overlay' },
          ...BLURS,
        }[name];
        expect(added[0].values, name).toEqual(started);
        await undo(page);
        await expect.poll(() => toolIds(page), name).toEqual([]);
      }
    }
  });

  test('what is added is picked alone: Delete takes it and nothing picked before', async ({
    page,
  }) => {
    const { stage } = ui(page);
    for (const x of [0.1, 0.6]) {
      await callTool(
        page,
        'add_layer',
        {
          photoId: null,
          toolId: 'layer:shape',
          values: {
            placement: { x, y: 0.3, width: 0.2, height: 0.3, rotation: 0 },
          },
          layerId: null,
        },
        'auto',
      );
    }
    const before = await toolIds(page);
    const shapes = before.filter((id) => id === 'layer:shape');
    expect(shapes).toHaveLength(2);
    const pickBoth = async () => {
      const box = await stage.boundingBox();
      if (!box) throw new Error('no photo');
      const at = (x: number) => ({ x: box.width * x, y: box.height * 0.45 });
      await stage.click({ position: at(0.2) });
      await stage.click({ position: at(0.7), modifiers: ['Shift'] });
    };
    for (const typed of ['curves', 'big title', 'rectangle']) {
      await pickBoth();
      await addByTyping(page, typed);
      await expect
        .poll(async () => (await steps(page)).length)
        .toBeGreaterThan(before.length);
      await page.keyboard.press('Delete');
      await expect.poll(() => toolIds(page), typed).toEqual(before);
    }
    // A second of the photo's own kind: laid over, and Delete takes that one.
    await addByTyping(page, 'brightness');
    const withOne = await steps(page);
    await pickBoth();
    await addByTyping(page, 'brightness');
    await expect
      .poll(async () => (await steps(page)).length)
      .toBe(withOne.length + 1);
    await page.keyboard.press('Delete');
    await expect.poll(() => steps(page)).toEqual(withOne);
  });

  test('the photo’s own three go on again and again, each picked with its settings', async ({
    page,
  }) => {
    const { selectionBar, layerRows } = ui(page);
    const three = {
      'Brightness & color': 'layer:adjust',
      'Highlights & shadows': 'layer:tone',
      Vignette: 'layer:vignette',
    };
    for (const name of Object.keys(three)) {
      for (const _ of ['the photo’s own', 'over it']) {
        const sheet = await openAdd(page);
        await search(sheet).fill(name);
        await sheet.getByRole('option', { name }).click();
        await expect(selectionBar.getByRole('region', { name })).toBeVisible();
      }
    }
    expect((await toolIds(page)).sort()).toEqual(
      Object.values(three).flatMap((toolId) => [toolId, toolId]),
    );

    await addByTyping(page, 'curves');
    await expect(
      selectionBar.getByRole('region', { name: 'Curves' }),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Those seven under one line, and the photo.
    await expect(layerRows).toHaveCount(9);
  });

  test('a layer with nothing to set shows its name and ⋯, and goes from there', async ({
    page,
  }) => {
    const { selectionBar } = ui(page);
    await addByTyping(page, 'ntsc');
    const bar = selectionBar.getByRole('region', { name: 'NTSC colors' });
    await expect(bar).toBeVisible();
    await ui(page).column.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: /^Delete/ }).click();
    await expect.poll(() => toolIds(page)).toEqual([]);
  });

  test('by the keys alone: type, move, add; Escape clears, then closes', async ({
    page,
  }) => {
    const { selectionBar } = ui(page);
    const sheet = await openAdd(page);
    await expect(search(sheet)).toBeFocused();
    // Nothing typed: the arrows and Enter do nothing.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(sheet).toBeVisible();

    await page.keyboard.type('color');
    const picked = sheet.locator('[role="option"][aria-selected="true"]');
    const options = sheet.getByRole('option');
    await expect(picked).toHaveCount(1);
    const nth = async () => {
      const id = await picked.getAttribute('id');
      expect(await search(sheet).getAttribute('aria-activedescendant')).toBe(
        id,
      );
      return options.evaluateAll(
        (all, id) => all.findIndex((each) => each.id === id),
        id,
      );
    };
    expect(await nth()).toBe(0);
    await page.keyboard.press('ArrowRight');
    expect(await nth()).toBe(1);
    await page.keyboard.press('ArrowDown');
    expect(await nth()).toBe(5);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowLeft');
    expect(await nth()).toBe(0);
    // The last results come into view as they are picked.
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
    await expect(picked).toBeInViewport({ ratio: 1 });

    await page.keyboard.press('Escape');
    await expect(search(sheet)).toHaveValue('');
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await openAdd(page);
    await page.keyboard.type('curves');
    await page.keyboard.press('Enter');
    await expect(
      selectionBar.getByRole('region', { name: 'Curves' }),
    ).toBeVisible();
  });

  test('letters still being put together keep Enter and Escape to themselves', async ({
    page,
  }) => {
    const sheet = await openAdd(page);
    await search(sheet).fill('curves');
    const press = (
      key: string,
      how: { isComposing?: boolean; keyCode?: number },
    ) =>
      search(sheet).evaluate(
        (input, { key, how }) => {
          input.dispatchEvent(
            new KeyboardEvent('keydown', {
              key,
              bubbles: true,
              cancelable: true,
              ...how,
            }),
          );
        },
        { key, how },
      );
    // As browsers say it, and as Safari does for the key that ends it.
    for (const how of [{ isComposing: true }, { keyCode: 229 }]) {
      for (const key of ['Enter', 'Escape', 'ArrowRight']) {
        await press(key, how);
      }
    }
    await expect(sheet).toBeVisible();
    await expect(search(sheet)).toHaveValue('curves');
    await expect(sheet.getByRole('option').first()).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await toolIds(page)).toEqual([]);
  });

  test('what can’t be added now says why, takes the focus and adds nothing', async ({
    page,
  }) => {
    const sheet = await openAdd(page);
    const off = page.locator('[data-tiles] button[aria-disabled="true"]');
    await sheet.getByRole('tab', { name: 'Images' }).click();
    await expect(off).toHaveCount(1);
    await expect(off).toHaveAccessibleName(
      'Another open photo Open another photo first',
    );
    await sheet.getByRole('tab', { name: 'Effects' }).click();
    await expect(off).toHaveCount(0);
    await sheet.getByRole('tab', { name: 'Adjustments' }).click();
    await expect(off).toHaveCount(1);
    await expect(off).toHaveAccessibleName('Camera RAW Open a RAW photo first');
    await off.focus();
    await expect(off).toBeFocused();
    await off.click({ force: true });
    await expect(sheet).toBeVisible();

    await search(sheet).fill('another open photo');
    await page.keyboard.press('Enter');
    await expect(
      sheet.locator('[aria-live]', { hasText: 'Open another photo first' }),
    ).toHaveCount(1);
    expect(await toolIds(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // With another photo open, it is on.
    await callTool(
      page,
      'duplicate_photo',
      { photoId: null, name: null },
      'auto',
    );
    await openAdd(page);
    await search(sheet).fill('photo');
    await expect(
      sheet.getByRole('option', { name: 'Another open photo' }),
    ).not.toHaveAttribute('aria-disabled');
    await search(sheet).fill('match color');
    await page.keyboard.press('Enter');
    await expect.poll(() => toolIds(page)).toEqual(['layer:match']);
  });

  test('alone, Displace and Apply image still change the photo', async ({
    page,
  }) => {
    const file = async () => {
      const { content } = await callTool(
        page,
        'render_photo',
        { photoId: null, maxSide: 200 },
        'ask',
      );
      return content.flatMap((part) =>
        part.type === 'image' ? part.data : [],
      );
    };
    const before = await file();
    expect(before).toHaveLength(1);
    for (const typed of ['displace', 'apply image']) {
      await addByTyping(page, typed);
      await idle(page);
      expect(await file(), typed).not.toEqual(before);
      await undo(page);
      await expect.poll(() => toolIds(page)).toEqual([]);
    }
  });

  test('what was added last comes first the next time, after a reload too', async ({
    page,
  }) => {
    let sheet = await openAdd(page);
    await expect(sheet.getByRole('tab')).toHaveText([
      'Text',
      'Shapes',
      'Images',
      'Adjustments',
      'Effects',
      'Filters',
      'Library',
    ]);
    await expect(sheet.getByRole('tab', { name: 'Text' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Escape');
    await addByTyping(page, 'curves');
    await addByTyping(page, 'star');
    sheet = await openAdd(page);
    // Told, not added: it doesn't count.
    await sheet.getByRole('tab', { name: 'Images' }).click();
    await sheet.getByRole('button', { name: 'Paste' }).click();

    await page.goto('/');
    await openWithPicker(page, [photo('another.png', 640, 400)]);
    sheet = await openAdd(page);
    await expect(sheet.getByRole('tab', { name: 'Recent' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('[data-tiles] button')).toHaveText([
      'Star',
      'Curves',
    ]);
    // With the storage blocked there is no such tab, and adding still works.
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const blocked = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
      Storage.prototype.getItem = blocked;
      Storage.prototype.setItem = blocked;
    });
    sheet = await openAdd(page);
    await expect(sheet.getByRole('tab')).toHaveCount(7);
    await page.keyboard.type('sepia');
    await page.keyboard.press('Enter');
    await expect.poll(() => toolIds(page)).toEqual(['layer:filter']);
  });

  test('nothing moves: tabs, typing, pictures coming in, scrolling', async ({
    page,
  }) => {
    const sheet = await openAdd(page);
    await settle(page);
    const parts =
      '[role="dialog"], [role="combobox"], [data-tiles], [role="dialog"] h2';
    const before = await measureLayout(page, parts);
    const tabsAt = () => sheet.getByRole('tablist').boundingBox();
    const tabs = await tabsAt();
    const same = async (when: string) => {
      expect(
        layoutChanges(before, await measureLayout(page, parts)),
        when,
      ).toEqual([]);
      expect(await tabsAt(), when).toEqual(tabs);
    };
    for (const tab of [
      'Shapes',
      'Images',
      'Effects',
      'Filters',
      'Adjustments',
    ]) {
      await sheet.getByRole('tab', { name: tab }).click();
      await same(tab);
    }
    const tiles = page.locator('[data-tiles] button');
    const boxes = () =>
      tiles.evaluateAll((all) =>
        all.map((each) => {
          const { x, y, width, height } = each.getBoundingClientRect();
          return [x, y, width, height].join();
        }),
      );
    const early = await boxes();
    await expect(tiles.nth(1).locator('img')).toBeVisible();
    await expect(tiles.nth(9).locator('img')).toBeVisible();
    expect(await boxes()).toEqual(early);
    await same('pictures');
    await tiles.last().scrollIntoViewIfNeeded();
    await same('scrolled');
    for (const typed of ['b', 'zzz', '']) {
      await search(sheet).fill(typed);
      await same(`typed “${typed}”`);
    }
  });

  test('says where a tile goes: dragged only where one can be', async ({
    page,
  }) => {
    const sheet = await openAdd(page);
    await expect(sheet).toContainText('Click to add · drag onto the photo');
    await sheet.getByRole('tab', { name: 'Effects' }).click();
    await expect(
      sheet.getByText('Click to add', { exact: true }),
    ).toBeVisible();
  });

  test('dragged, a tile lands on a photo the sheet covers whole', async ({
    page,
  }) => {
    const stage = page.getByRole('region', { name: 'Photo', exact: true });
    const under = (await stage.boundingBox()) as Box;
    const [x, y] = [under.x + under.width / 4, under.y + under.height * 0.7];
    for (const [tab, name, toolId] of [
      ['Shapes', 'Star', 'layer:shape'],
      ['Text', 'Big title', 'layer:text'],
    ]) {
      const sheet = await openAdd(page);
      // The premise, once the sheet has grown in: none of the photo shows.
      await expect
        .poll(async () => {
          const over = (await sheet.boundingBox()) as Box;
          return (
            over.x <= under.x &&
            over.y <= under.y &&
            over.x + over.width >= under.x + under.width &&
            over.y + over.height >= under.y + under.height
          );
        })
        .toBe(true);
      await sheet.getByRole('tab', { name: tab }).click();
      await sheet.getByRole('button', { name, exact: true }).hover();
      await page.mouse.down();

      // Out of the way while it is dragged; let go off the photo, back as
      // it was with nothing added.
      await page.mouse.move(x, y, { steps: 5 });
      await expect(sheet).toHaveCSS('opacity', '0');
      await page.mouse.move(under.x - 40, under.y - 40, { steps: 5 });
      await page.mouse.up();
      await expect(sheet).toHaveCSS('opacity', '1');
      expect(await toolIds(page)).toEqual([]);

      await sheet.getByRole('button', { name, exact: true }).hover();
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 5 });
      await expect(sheet).toHaveCSS('opacity', '0');
      await page.mouse.up();
      await expect(sheet).toBeHidden();
      await expect.poll(() => toolIds(page)).toEqual([toolId]);
      const [{ values }] = await steps(page);
      const placed = values?.placement as Record<string, number>;
      // Where it was let go, not in the middle.
      expect(placed.x + placed.width / 2).toBeCloseTo(0.25, 1);
      expect(placed.y + placed.height / 2).toBeCloseTo(0.7, 1);
      await undo(page);
      await expect.poll(() => toolIds(page)).toEqual([]);
    }
  });
});

test('no picture where nothing would show: a clear, a one-color and the smallest photo', async ({
  page,
}) => {
  await watchTiles(page);
  await page.goto('/');
  for (const [width, height, background] of [
    [300, 200, 'transparent'],
    [300, 200, '#3366cc'],
    [1, 1, '#ffffff'],
  ] as const) {
    await newCanvas(page, width, height, background);
    await idle(page);
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Effects' }).click();
    await settle(page);
    await expect(page.locator('[data-tiles] img')).toHaveCount(0);
    await search(sheet).fill('gaussian blur');
    await page.keyboard.press('Enter');
    await expect.poll(() => toolIds(page)).toEqual(['layer:blur']);
    await idle(page);
  }
  expect(await tilesAsked(page)).toBe(0);
});

test('a very long and a very tall photo fill the tile by their middle', async ({
  page,
}) => {
  await watchTiles(page);
  await page.goto('/');
  for (const [width, height] of [
    [10_000, 100],
    [100, 10_000],
  ]) {
    await openWithPicker(
      page,
      [scene(width, height, `${width}x${height}.png`)],
      undefined,
    );
    await idle(page);
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Effects' }).click();
    const first = page.locator('[data-tiles] img').first();
    await expect(first).toBeVisible();
    const [w, h] = await first.evaluate((img) => {
      const { naturalWidth, naturalHeight } = img as HTMLImageElement;
      return [naturalWidth, naturalHeight];
    });
    // The box's shape, so nothing is stretched or left empty.
    expect(w / h).toBeCloseTo(146 / 64, 1);
    await search(sheet).fill('sharpen');
    await page.keyboard.press('Enter');
    await expect.poll(() => toolIds(page)).toEqual(['layer:sharpen']);
    await idle(page);
    await ui(page).homeButton.click();
  }
});

test('a picture whose layer can’t be drawn leaves its icon, and the next are drawn', async ({
  page,
}) => {
  await watchTiles(page, { breakDisplace: true });
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Filters' }).click();
  const tile = (name: string) =>
    sheet.getByRole('button', { name, exact: true });
  await tile('Displace').scrollIntoViewIfNeeded();
  for (const name of ['Four-way mirror', 'Offset', 'Shear']) {
    await expect(tile(name).locator('img')).toBeVisible();
  }
  await expect(tile('Displace').locator('img')).toHaveCount(0);
  await expect(tile('Displace').locator('svg')).toBeVisible();
});

test('closed, the sheet draws nothing more', async ({ page }) => {
  await watchTiles(page);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Effects' }).click();
  await expect(page.locator('[data-tiles] img').first()).toBeVisible();
  await page.keyboard.press('Escape');
  const asked = await tilesAsked(page);
  await callTool(page, 'render_photo', { photoId: null }, 'ask');
  await settle(page);
  expect(await tilesAsked(page)).toBeLessThanOrEqual(asked + 1);
});

/** Opens a photo from a camera RAW file, its decoder stood in for. */
async function openRaw(page: Page) {
  await standInLibRaw(
    page,
    40,
    40,
    Array.from({ length: 1600 }, () => [9000, 6000, 3000]).flat(),
  );
  await page.goto('/');
  await openWithPicker(page, [
    {
      name: 'scene.arw',
      mimeType: 'image/x-raw',
      buffer: Buffer.from('not really a raw'),
    },
  ]);
}

test('Camera RAW on a photo opened from one: the photo’s values, no layer', async ({
  page,
}) => {
  await openRaw(page);
  await addByTyping(page, 'curves');
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Adjustments' }).click();
  const tile = sheet.getByRole('button', { name: 'Camera RAW' });
  await expect(tile).not.toHaveAttribute('aria-disabled', 'true');
  await expect(tile).toHaveText('Camera RAW');
  await tile.click();
  await expect(sheet).toBeHidden();
  const { selectionBar } = ui(page);
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
  const exposure = selectionBar.getByRole('spinbutton', { name: 'Exposure' });
  await expect(exposure).toBeVisible();
  expect(await toolIds(page)).toEqual(['layer:curve']);
  await exposure.fill('-1');
  await expect.poll(() => toolIds(page)).toEqual(['layer:raw', 'layer:curve']);

  // Its step picked by an agent: its values, and not the data they are on.
  const { stepId } = (await steps(page))[0];
  await callTool(
    page,
    'select',
    { photoId: null, id: stepId, same: null },
    'auto',
  );
  const raw = selectionBar.getByRole('region', { name: 'Camera RAW' });
  await expect(raw.getByRole('spinbutton', { name: 'Exposure' })).toHaveValue(
    '-1',
  );
  await expect(raw).not.toContainText('Camera data');
});

for (const [language, path, add] of [
  ['English', '/', { adjustments: 'Adjustments', images: 'Images' }],
  ['Korean', '/ko', { adjustments: '보정', images: '이미지' }],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`fits and cuts nothing: ${language}, ${theme}, a wide and a low window`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await openWithPicker(page, [scene()]);
      const sheet = await openAdd(page);
      for (const [width, height] of [
        [1280, 800],
        [1024, 520],
      ]) {
        await page.setViewportSize({ width, height });
        for (const tab of await sheet.getByRole('tab').all()) {
          await tab.click();
          await settle(page);
          await expectNoCutText(page, `${language} › ${await tab.innerText()}`);
          await expectNoHorizontalOverflow(page);
          expect(await wrappedLabels(page)).toEqual([]);
          const box = await sheet.boundingBox();
          const stage = await page.locator('[data-stage]').boundingBox();
          if (!box || !stage) throw new Error('not laid out');
          expect(box.y).toBeGreaterThanOrEqual(stage.y + 15.5);
          expect(box.y + box.height).toBeLessThanOrEqual(
            stage.y + stage.height - 15.5,
          );
        }
      }
      await expect(sheet.getByRole('tab', { name: add.images })).toBeVisible();
      await expect(
        sheet.getByRole('tab', { name: add.adjustments }),
      ).toBeVisible();
    });
  }
}

test('in Korean, found in Korean and in English', async ({ page }) => {
  await page.goto('/ko');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const sheet = await openAdd(page);
  const first = sheet.getByRole('option').first();
  for (const [typed, found] of [
    ['곡선', '커브'],
    ['curves', '커브'],
    ['흑백', '흑백'],
    ['모자이크', '모자이크'],
    ['픽셀화', '모자이크'],
    ['크기', '이미지 크기'],
    ['업스케일', '이미지 크기'],
    ['인쇄', '이미지 크기'],
    ['상품', '상품 사진 틀'],
    ['색 입히기', '색 입히기'],
  ]) {
    await search(sheet).fill(typed);
    await expect(first, typed).toHaveText(found);
  }
  for (const typed of ['매팅', 'matting', '반복', 'repeat']) {
    await search(sheet).fill(typed);
    await expect(
      sheet.getByRole('option', { name: /^(매팅|반복)$/ }),
      typed,
    ).toHaveCount(0);
  }
  await search(sheet).fill('없는말');
  await expect(sheet.getByRole('status')).toHaveText('그런 이름이 없습니다.');
});
