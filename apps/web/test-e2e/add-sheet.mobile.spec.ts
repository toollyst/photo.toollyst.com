import type { Locator } from '@playwright/test';

import {
  openAdd,
  SEEN,
  scene,
  tilePictures,
  toolIds,
  VARIED,
  watchTiles,
} from './add-sheet';
import { closeValues } from './column';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from './fixtures';

/*
 * The Add sheet on a phone (360 px wide, the narrowest): from the bottom,
 * two tiles across so the longest name and why a tile is off fit, tabs and
 * search for a finger, and clear of the keyboard.
 */

test.use({ viewport: { width: 360, height: 740 } });

/** The least height of what matches: 44 px for a finger. */
const lowest = (all: Locator) =>
  all.evaluateAll((each) =>
    Math.min(...each.map((one) => one.getBoundingClientRect().height)),
  );

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`fits a phone, for a finger: ${language}, ${theme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await openWithPicker(page, [scene()]);
      const sheet = await openAdd(page);
      await settle(page);
      // No keyboard until it is asked for.
      await expect(sheet.getByRole('combobox')).not.toBeFocused();
      const height = (await sheet.boundingBox())?.height;
      for (const tab of await sheet.getByRole('tab').all()) {
        await tab.click();
        await settle(page);
        await expect(tab).toBeInViewport({ ratio: 1 });
        const name = `${language} › ${await tab.innerText()} on a phone`;
        await expectNoCutText(page, name);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page), name).toEqual([]);
        // The library is empty yet: its two buttons, no tiles.
        const empty = /^(Library|라이브러리)$/.test(await tab.innerText());
        expect(
          await lowest(
            // The way to the photo's own text is a row, not a tile.
            page.locator('[data-tiles] button:not([data-photo-text-way])'),
          ),
          name,
        ).toBe(empty ? 44 : 92);
        // From the bottom, the same height whatever it shows.
        const box = await sheet.boundingBox();
        expect(box?.height, name).toBe(height);
        expect(box && box.y + box.height).toBeLessThanOrEqual(740);
      }
      expect(await lowest(sheet.getByRole('tab'))).toBeGreaterThanOrEqual(44);
      expect(await lowest(sheet.getByRole('combobox'))).toBeGreaterThanOrEqual(
        44,
      );
    });
  }
}

test('two tiles across, each picture no larger than the screen draws it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await watchTiles(page);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Effects' }).click();
  const tops = await page
    .locator('[data-tiles] button')
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top));
  expect(tops[1]).toBe(tops[0]);
  expect(tops[2]).toBeGreaterThan(tops[0]);
  const { shown } = await tilePictures(page, ['Blur by depth']);
  for (const { name, apart, varied, picture, box } of shown) {
    expect(apart, name).toBeGreaterThanOrEqual(SEEN);
    // One color is what it makes of a photo.
    if (name !== 'Average color') {
      expect(varied, name).toBeGreaterThanOrEqual(VARIED);
    }
    expect(picture[0], name).toBeLessThanOrEqual(box[0]);
    expect(picture[1], name).toBeLessThanOrEqual(box[1]);
  }
});

test('what is added shows its values in the sheet at once, however often it is added', async ({
  page,
}) => {
  const { column } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  for (let i = 0; i < 2; i++) {
    const sheet = await openAdd(page);
    await sheet.getByRole('combobox').fill('vignette');
    await sheet.getByRole('option', { name: 'Vignette' }).click();
    await expect(sheet).toBeHidden();
    await expect(column.getByRole('heading', { level: 2 })).toHaveText(
      'Vignette',
    );
    await expect(column.getByRole('slider').first()).toBeVisible();
    await closeValues(page);
  }
  expect(await toolIds(page)).toEqual(['layer:vignette', 'layer:vignette']);
  const sheet = await openAdd(page);
  await sheet.getByRole('combobox').fill('curves');
  await sheet.getByRole('option', { name: 'Curves' }).click();
  await expect(column.getByRole('region', { name: 'Curves' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('over the keyboard: the search and the first results stay in sight', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const sheet = await openAdd(page);
  await sheet.getByRole('combobox').tap();
  await sheet.getByRole('combobox').fill('color');
  for (const keyboard of [300, 380]) {
    // What a phone's browser says when its keyboard is up.
    await page.evaluate((covered) => {
      const view = window.visualViewport;
      if (!view) throw new Error('no visual viewport');
      const height = window.innerHeight - covered;
      Object.defineProperty(view, 'height', {
        configurable: true,
        get: () => height,
      });
      view.dispatchEvent(new Event('resize'));
    }, keyboard);
    await settle(page);
    for (const part of [
      sheet.getByRole('combobox'),
      sheet.getByRole('option').first(),
    ]) {
      const box = await part.boundingBox();
      if (!box) throw new Error('not on the page');
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(740 - keyboard);
    }
  }
  // Escape, on a keyboard that has one: what is typed, then the sheet.
  await page.keyboard.press('Escape');
  await expect(sheet.getByRole('combobox')).toHaveValue('');
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});
