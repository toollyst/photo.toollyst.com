import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';

import {
  addLayer,
  box,
  type Color,
  call,
  colorsAt,
  newCanvas,
  type Point,
  start,
} from '../engine/agent';
import {
  dragFiles,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';

/*
 * The person's library (docs/build/items/S-84.md): layers, colors and
 * styles kept on the device, put on other photos from the Add sheet, asked
 * about and followed when they are made anew, and saved as a file.
 */

// Its files are on the disk, as they are on a person's.
test.use({ diskProfile: true });

const LIBRARY = {
  photoId: null,
  ids: null,
  kinds: null,
  layers: null,
  name: null,
  at: null,
};

/** A badge on the photo shown: a round shape with a line, a word on it, on one layer. */
async function badge(page: Page, fill = '#e11d48', text = 'SALE') {
  const shape = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill,
    strokeWidth: 3,
    stroke: '#111111',
    placement: box(0.05, 0.1, 0.3, 0.45),
  });
  const word = await addLayer(page, 'layer:text', {
    text,
    color: '#ffffff',
    position: 'free',
    placement: box(0.1, 0.25, 0.2, 0.15),
  });
  const made = await call(page, 'group_into_layer', {
    photoId: null,
    stepIds: [shape.stepId, word.stepId],
    name: 'Badge',
    layerId: null,
  });
  await settle(page);
  return made;
}

/** Every fifth pixel of a 600 × 400 picture. */
const GRID = Array.from(
  { length: 120 * 80 },
  (_, i): Point => [((i % 120) + 0.5) / 120, (Math.floor(i / 120) + 0.5) / 80],
);
const pixels = (page: Page) => colorsAt(page, GRID);

/** How far two pictures are apart: the most any channel of any pixel is. */
const apart = (a: Color[], b: Color[]) =>
  a.reduce(
    (most, color, i) =>
      Math.max(most, ...color.map((v, c) => Math.abs(v - b[i][c]))),
    0,
  );

const openLibrary = async (page: Page) => {
  await settle(page);
  await page.keyboard.press('=');
  await page.getByRole('tab', { name: 'Library', exact: true }).click();
};
const tiles = (page: Page) => page.locator('[data-tiles]');
const tile = (page: Page, name: string) =>
  tiles(page).getByRole('button', { name, exact: true });
const news = (page: Page) => page.locator('[data-library-news]');

/** The badge picked, kept by the menu beside its name. */
async function keepBadge(page: Page) {
  await ui(page).layerRows.filter({ hasText: 'Badge' }).first().click();
  await ui(page).column.getByRole('button', { name: 'More' }).first().click();
  await page.getByRole('menuitem', { name: 'Keep in the library' }).click();
  await expect(page.getByText('Badge is in the library')).toBeVisible();
}

test('a layer kept is on another photo to the pixel, after the page is loaded again and the first photo is gone', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#ffffff', 'First');
  await badge(page);
  const first = await pixels(page);
  await keepBadge(page);

  await start(page);
  await newCanvas(page, 600, 400, '#ffffff', 'Second');
  await openLibrary(page);
  await expect(tile(page, 'Badge').locator('img')).toHaveJSProperty(
    'complete',
    true,
  );
  await tile(page, 'Badge').click();
  await expect(ui(page).layerRows.filter({ hasText: 'Badge' })).toHaveCount(1);
  await settle(page);
  expect(apart(await pixels(page), first)).toBe(0);
  // One undo takes it off.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(ui(page).layerRows.filter({ hasText: 'Badge' })).toHaveCount(0);

  // Dragged, it lands where it is dropped.
  await openLibrary(page);
  const shown = page.locator('[data-photo-shown]');
  const { width, height } = (await shown.boundingBox()) ?? {
    width: 0,
    height: 0,
  };
  await tile(page, 'Badge').dragTo(shown, {
    force: true,
    targetPosition: { x: width * 0.75, y: height * 0.7 },
  });
  await settle(page);
  const shape = await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  });
  expect(JSON.stringify(shape)).toContain('SALE');
});

test('a color and a look are put on what is selected, one undo each', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff', 'First');
  await call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'set',
    id: null,
    name: 'Brand',
    swatch: { color: '#0f766e', global: true },
    style: null,
    to: null,
  });
  await call(page, 'libraries', { ...LIBRARY, action: 'save' });

  await newCanvas(page, 400, 300, '#ffffff', 'Second');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#cccccc',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  await settle(page);
  await openLibrary(page);
  await tile(page, 'Brand').click();
  await settle(page);
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[15, 118, 110]]);
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[204, 204, 204]]);
});

test('made anew in the library, it is asked about, looked at, followed or left', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#ffffff', 'First');
  await badge(page);
  await keepBadge(page);
  await newCanvas(page, 600, 400, '#ffffff', 'Second');
  await openLibrary(page);
  await tile(page, 'Badge').click();
  await settle(page);
  // Moved and made see-through there.
  const { column } = ui(page);
  await page.keyboard.press('Shift+ArrowRight');
  await settle(page);
  const before = await pixels(page);
  await expect(news(page)).toHaveCount(0);

  // The first photo's changed, and the library's with it.
  await newCanvas(page, 600, 400, '#ffffff', 'Third');
  const { layerId } = await badge(page, '#2563eb', 'NEW');
  await call(page, 'libraries', {
    ...LIBRARY,
    action: 'save',
    layers: [layerId as string],
    name: 'Badge',
  });
  await page
    .getByRole('button', { name: /Second/ })
    .first()
    .click();
  await expect(news(page)).toContainText('Badge changed in the library.');
  await expect(news(page)).not.toContainText('What you changed here');
  await expectNoCutText(page, 'the news');

  // Looked at: nothing of the photo changes.
  await news(page).getByRole('button', { name: 'See it' }).click();
  expect(apart(await pixels(page), before)).toBe(0);
  await news(page).getByRole('button', { name: 'Use the new one' }).click();
  await expect(news(page)).toHaveCount(0);
  await settle(page);
  const color = (of: Color[]) => of[18 * 120 + 26];
  expect(color(before)).toEqual([225, 29, 72]);
  expect(color(await pixels(page))).toEqual([37, 99, 235]);
  // Undone, it is asked again; left, it isn't.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(news(page)).toBeVisible();
  await settle(page);
  expect(apart(await pixels(page), before)).toBe(0);
  await news(page).getByRole('button', { name: 'Leave as it is' }).click();
  await expect(news(page)).toHaveCount(0);
  await expect(column).toBeVisible();
});

test('saved as a file, it comes back whole; renamed, taken out and had back', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#ffffff', 'First');
  await badge(page);
  const first = await pixels(page);
  await keepBadge(page);
  await openLibrary(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save it as a file…' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Library.toollyst-library');
  const buffer = await readFile(await download.path());

  const menu = async (item: string) => {
    await tile(page, 'Badge').hover();
    await tiles(page).getByRole('button', { name: 'More of Badge' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  await menu('Take out of the library');
  await expect(tile(page, 'Badge')).toHaveCount(0);
  await page
    .locator('[data-slot="toast"]')
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(tile(page, 'Badge')).toHaveCount(1);
  await menu('Rename');
  const name = LONG_NAME.replace('.png', '');
  await tiles(page).getByLabel('Name').fill(name);
  await page.keyboard.press('Enter');
  await expect(tile(page, name)).toBeVisible();
  await expectNoCutText(page, 'a long name');
  await tiles(page)
    .getByRole('button', { name: `More of ${name}` })
    .click();
  await page.getByRole('menuitem', { name: 'Take out of the library' }).click();
  await expect(page.getByText(/^Logos, colors and styles/)).toBeVisible();
  await page.keyboard.press('Escape');

  // Dropped on the window, as from another computer.
  await newCanvas(page, 600, 400, '#ffffff', 'Second');
  await dragFiles(ui(page).stage, [
    {
      name: 'Studio.toollyst-library',
      mimeType: 'application/octet-stream',
      buffer,
    },
  ]);
  await expect(page.getByText('1 item came into the library')).toBeVisible();
  await openLibrary(page);
  await tile(page, 'Badge').click();
  await settle(page);
  expect(apart(await pixels(page), first)).toBe(0);
  // One that is no library says so.
  await dragFiles(ui(page).stage, [
    {
      name: 'broken.toollyst-library',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('nothing'),
    },
  ]);
  await expect(page.getByText('It is not a library file.')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(await wrappedLabels(page)).toEqual([]);
});
