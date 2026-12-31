import type { Page } from '@playwright/test';

import {
  dragFiles,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  test,
} from '../fixtures';
import { infoOf } from './library';
import {
  BUSAN,
  gpxFile,
  loseStreets,
  onPage,
  SEOUL,
  stubStreets,
  underPage,
  withMap,
} from './placed';

/*
 * Home's map (docs/build/items/N-10.md): each photo with a place a dot,
 * photos put on it, a track, places kept, and the streets, which come over
 * the network only once they are asked for.
 */

const NAMSAN = { latitude: 37.5512, longitude: 126.9882 };
const PLACES = { 0: SEOUL, 1: BUSAN, 2: NAMSAN };

const undo = (page: Page) =>
  page.getByRole('button', { name: 'Undo', exact: true }).first().click();

const placeOf = async (page: Page, id: string) =>
  (await infoOf(page, id))?.location as
    | { latitude: number; longitude: number }
    | undefined;

/** The photo is where that point of the page was, to a pixel. */
async function expectPlaced(
  page: Page,
  id: string,
  at: { latitude: number; longitude: number },
  zoom: number,
) {
  await expect.poll(() => placeOf(page, id)).toBeTruthy();
  const place = await placeOf(page, id);
  const pixel = 360 / (512 * 2 ** zoom);
  expect(Math.abs((place?.latitude ?? 0) - at.latitude)).toBeLessThan(pixel);
  expect(Math.abs((place?.longitude ?? 0) - at.longitude)).toBeLessThan(pixel);
}

test('the map shows where photos were taken, and lists those on it, asking the network for nothing', async ({
  page,
}) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    // The page's own fonts, and the site's pictures under Home here.
    const isOwn = /localhost|127\.0\.0\.1|fonts\.g|\/gh\/toollyst\//.test(url);
    if (/^https?:/.test(url) && !isOwn) outside.push(url);
  });
  const { open, map, listed, cell, show, view } = await withMap(
    page,
    30,
    PLACES,
  );
  await open();
  // Every one with a place is on it to begin with.
  await expect(listed.getByRole('listitem')).toHaveCount(3);
  await expect(page.locator('[data-map-photos="3"]')).toBeAttached();

  // Nearer to Seoul: Busan is off the map, and out of the list.
  const near = await onPage(page, SEOUL);
  const seoul = { x: Math.round(near.x), y: Math.round(near.y) };
  const under = await underPage(page, seoul.x, seoul.y);
  await page.mouse.move(seoul.x, seoul.y);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -300);
  await expect(listed.getByRole('listitem')).toHaveCount(2);
  await expect(cell('kept-00001')).toHaveCount(0);
  // What was under the pointer is there still.
  await expect
    .poll(async () => {
      const { x, y } = await onPage(page, under);
      return Math.hypot(x - seoul.x, y - seoul.y);
    })
    .toBeLessThan(1);

  // A dot pressed: its photo is picked.
  const namsan = await onPage(page, NAMSAN);
  await page.mouse.click(namsan.x, namsan.y);
  await expect(page.getByText('1 selected')).toBeVisible();
  await expect(cell('kept-00002').getByRole('checkbox')).toBeChecked();

  // Pulled as far as the hand goes.
  await page.getByRole('button', { name: 'Deselect' }).click();
  const before = await onPage(page, SEOUL);
  await page.mouse.move(seoul.x + 60, seoul.y + 90);
  await page.mouse.down();
  await page.mouse.move(seoul.x + 160, seoul.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.round((await onPage(page, SEOUL)).x - before.x))
    .toBe(100);
  expect(Math.round((await onPage(page, SEOUL)).y - before.y)).toBe(-50);

  await page.getByRole('button', { name: 'Show every photo' }).click();
  await expect(listed.getByRole('listitem')).toHaveCount(3);
  await show('No place');
  await expect(cell('kept-00029')).toBeVisible();
  await expect(cell('kept-00000')).toHaveCount(0);

  // As it was left, the next time.
  const left = await view();
  await page.reload();
  await open();
  await expect(map).toBeVisible();
  expect(await view()).toEqual(left);
  expect(outside).toEqual([]);
});

test('photos are pulled onto the map, or picked and put where it is pressed', async ({
  page,
}) => {
  const { open, map, cell, show, view } = await withMap(page, 30, PLACES);
  await open();
  await show('No place');
  const box = await map.boundingBox();
  if (!box) throw new Error('no map');
  const at = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.6 };

  await cell('kept-00029').hover();
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y, { steps: 6 });
  await expect(page.locator('[data-pulled]')).toBeVisible();
  await page.mouse.move(at.x, at.y);
  await page.mouse.up();
  await expect(page.getByText('1 photo is placed')).toBeVisible();
  const { zoom } = await view();
  await expectPlaced(
    page,
    'kept-00029',
    await underPage(page, at.x, at.y),
    zoom,
  );
  // It isn't among those with no place, and no photo opened.
  await expect(cell('kept-00029')).toHaveCount(0);
  await expect(map).toBeVisible();
  await undo(page);
  await expect(cell('kept-00029')).toBeVisible();
  await expect.poll(() => placeOf(page, 'kept-00029')).toBeFalsy();

  // Let go elsewhere, or let be: nowhere.
  await cell('kept-00028').hover();
  await page.mouse.down();
  await page.mouse.move(at.x, at.y, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('[data-pulled]')).toHaveCount(0);
  expect(await placeOf(page, 'kept-00028')).toBeFalsy();

  // Picked, then the map pressed.
  for (const id of ['kept-00028', 'kept-00027']) {
    await cell(id)
      .locator('[data-photo-press]')
      .click({ modifiers: ['ControlOrMeta'] });
  }
  await page.getByRole('button', { name: 'Place 2 photos' }).click();
  await expect(
    page.getByText('Press the map where they were taken.'),
  ).toBeVisible();
  await page.mouse.click(at.x, at.y);
  await expect(page.getByText('2 photos are placed')).toBeVisible();
  for (const id of ['kept-00028', 'kept-00027']) {
    await expectPlaced(page, id, await underPage(page, at.x, at.y), zoom);
  }
});

test('all of it by keys', async ({ page }) => {
  const { open, map, cell, show, view } = await withMap(page, 30, PLACES);
  await open();
  await show('No place');
  await cell('kept-00029').locator('[data-photo-press]').focus();
  await page.keyboard.press('Shift+Space');
  await page.getByRole('button', { name: 'Place 1 photo' }).focus();
  await page.keyboard.press('Enter');
  await map.focus();
  const before = await view();
  await page.keyboard.press('+');
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => (await view()).zoom)
    .toBeCloseTo(before.zoom + 1, 5);
  const middle = await view();
  expect(middle.longitude).toBeGreaterThan(before.longitude);
  await page.keyboard.press('Enter');
  await expectPlaced(page, 'kept-00029', middle, middle.zoom);
  await page.keyboard.press('0');
  await show('On the map');
  await expect(cell('kept-00001')).toBeVisible();
});

test('a track places the photos taken along it, on the camera’s clock', async ({
  page,
}) => {
  // Taken in Seoul from 11:10, 11:40 and long after; one has a place already.
  const { open, map, listed, cell } = await withMap(
    page,
    30,
    { 10: BUSAN },
    {
      10: { taken: '2026-09-29T11:20:00' },
      11: { taken: '2026-09-29T11:10:00' },
      12: { taken: '2026-09-29T11:42:30' },
      13: { taken: '2026-09-29T22:00:00' },
    },
  );
  await open();
  // 11:00 to 13:00 there.
  await dragFiles(map, [
    gpxFile(LONG_NAME.replace(/\.\w+$/, '.gpx'), SEOUL, '2026-09-29T02:00:00Z'),
  ]);
  const card = page.getByRole('region', { name: 'Place by a track' });
  await expect(card).toBeVisible();
  await expect(card.getByLabel('The camera’s time zone')).toHaveValue('540');
  await expect(card.getByRole('status')).toHaveText(
    '2 of 29 photos were taken on it.',
  );
  await expectNoCutText(page, 'a track');
  // Another clock: none of them is on it.
  await card.getByLabel('The camera’s time zone').selectOption('-300');
  await expect(card.getByRole('status')).toHaveText(
    '0 of 29 photos were taken on it.',
  );
  await expect(card.getByRole('button', { name: 'Place them' })).toBeDisabled();
  await card.getByLabel('The camera’s time zone').selectOption('540');
  await card.getByText('Those with a place too').click();
  await expect(card.getByRole('status')).toHaveText(
    '3 of 30 photos were taken on it.',
  );
  await card.getByText('Those with a place too').click();
  await card.getByRole('button', { name: 'Place them' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText('2 photos are placed')).toBeVisible();
  await expect
    .poll(() => placeOf(page, 'kept-00011'))
    .toEqual({ latitude: 37.5685, longitude: 126.978 });
  // Between two points: 42 and a half minutes, 8.5 of its steps.
  await expect
    .poll(() => placeOf(page, 'kept-00012'))
    .toEqual({ latitude: 37.575, longitude: 126.978 });
  expect(await placeOf(page, 'kept-00010')).toBeFalsy();
  // The map went to the track: they are listed.
  await expect(listed.getByRole('listitem')).toHaveCount(2);
  await expect(cell('kept-00011')).toBeVisible();
  await undo(page);
  await expect.poll(() => placeOf(page, 'kept-00011')).toBeFalsy();

  // One that says no times.
  await dragFiles(map, [
    {
      name: 'route.gpx',
      mimeType: '',
      buffer: Buffer.from('<gpx><rte><rtept lat="1" lon="2"/></rte></gpx>'),
    },
  ]);
  await expect(page.getByText('Couldn’t read route.gpx')).toBeVisible();
});

test('a place is kept, and photos taken there come to it', async ({ page }) => {
  const { open, map, cell, show } = await withMap(page, 30, PLACES);
  await open();
  const seoul = await onPage(page, SEOUL);
  await page.mouse.move(seoul.x, seoul.y);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -300);
  // Seoul in the middle.
  const at = await onPage(page, SEOUL);
  const box = await map.boundingBox();
  if (!box) throw new Error('no map');
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x + 30, at.y + 30);
  await page.mouse.down();
  await page.mouse.move(middle.x + 30, middle.y + 30, { steps: 4 });
  await page.mouse.up();

  await page.getByRole('button', { name: 'Keep this place…' }).click();
  const card = page.getByRole('region', { name: 'Keep this place' });
  await card.getByLabel('Name').fill(`${LONG_NAME} of the city`);
  await card.getByLabel('Name').fill('Downtown');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Downtown is kept')).toBeVisible();
  const side = page.getByRole('navigation', { name: 'What the photos are in' });
  await side.getByRole('button', { name: /^Downtown/ }).click();
  await expect(cell('kept-00000')).toBeVisible();
  await expect(cell('kept-00001')).toHaveCount(0);

  // One placed there later is in it too.
  await open();
  await show('No place');
  await cell('kept-00029')
    .locator('[data-photo-press]')
    .click({ modifiers: ['ControlOrMeta'] });
  await page.keyboard.press('i');
  await page
    .getByRole('complementary', { name: 'Information' })
    .getByRole('button', { name: 'Change the place' })
    .click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByRole('button', { name: 'Downtown' }).click();
  await expect(dialog).toBeHidden();
  await page.keyboard.press('i');
  await side.getByRole('button', { name: /^Downtown/ }).click();
  await expect(cell('kept-00029')).toBeVisible();

  // Larger, from its menu: Busan is in it too.
  const row = side.getByRole('listitem').filter({ hasText: 'Downtown' });
  await row.hover();
  await row.getByRole('button', { name: 'What to do with Downtown' }).click();
  await page.getByRole('menuitem', { name: 'Change it on the map' }).click();
  const change = page.getByRole('region', { name: 'Change the place' });
  await expect(change.getByLabel('Name')).toHaveValue('Downtown');
  await change.getByRole('slider', { name: 'How far round it goes' }).focus();
  await page.keyboard.press('End');
  await change.getByRole('button', { name: 'Save' }).click();
  await side.getByRole('button', { name: /^Downtown/ }).click();
  await expect(cell('kept-00001')).toBeVisible();
});

test('a place written down, a link, and back to what the file says', async ({
  page,
}) => {
  const { cell, map } = await withMap(page, 30, { 29: SEOUL });
  await cell('kept-00029')
    .locator('[data-photo-press]')
    .click({ modifiers: ['ControlOrMeta'] });
  await page.keyboard.press('i');
  const info = page.getByRole('complementary', { name: 'Information' });
  await expect(info.getByText('37.5665, 126.9780')).toBeVisible();
  const change = async () => {
    await info.getByRole('button', { name: 'Change the place' }).click();
    return page.locator('[data-slot="dialog-content"]');
  };
  let dialog = await change();
  const field = dialog.getByLabel('Latitude and longitude, or a map’s link');
  await field.fill('City Hall');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toContainText('That says no place.');
  await field.fill('https://www.google.com/maps/@35.1796,129.0756,15z');
  await expect(dialog.getByText('35.1796, 129.0756')).toBeVisible();
  await field.press('Enter');
  await expect(dialog).toBeHidden();
  await expect.poll(() => placeOf(page, 'kept-00029')).toEqual(BUSAN);
  await expect(info.getByText('35.1796, 129.0756')).toBeVisible();
  dialog = await change();
  await dialog.getByRole('button', { name: 'As the file says' }).click();
  await expect(info.getByText('37.5665, 126.9780')).toBeVisible();
  // Shown on the map from there.
  await info.getByRole('button', { name: '37.5665, 126.9780' }).click();
  await expect(map).toBeVisible();
  await expect(page.locator('[data-photo]')).toHaveCount(1);
});

test('photos are filtered by whether they have a place', async ({ page }) => {
  const { cell } = await withMap(page, 30, PLACES);
  await expect(cell('kept-00029')).toBeVisible();
  await page.getByRole('button', { name: 'Filter' }).click();
  await page
    .getByRole('group', { name: 'Place' })
    .getByRole('button', { name: 'Has one' })
    .click();
  await expect(page.locator('[data-photo]')).toHaveCount(3);
});

test('streets come once they are asked for; with no network only they are gone', async ({
  page,
  context,
}) => {
  await stubStreets(page);
  const { open, map, cell, show, view, listed } = await withMap(
    page,
    30,
    PLACES,
  );
  await open();
  const asked = () =>
    page.evaluate(
      () =>
        (window as unknown as { streets?: { all: number } }).streets?.all ?? 0,
    );
  await page.getByRole('button', { name: 'Streets', exact: true }).click();
  await expect(
    page.getByText(/It can tell which part of the world the map shows/),
  ).toBeVisible();
  expect(await asked()).toBe(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Streets', exact: true }).click();
  await page.getByRole('button', { name: 'Turn on the streets' }).click();
  await expect(page.locator('[data-map-streets="shown"]')).toBeAttached();
  await expect(
    page.getByRole('link', { name: '© OpenStreetMap' }),
  ).toBeVisible();
  // Under the photos, wherever the map goes; names in this language.
  await map.focus();
  await page.keyboard.press('+');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);
  const { latitude, longitude, zoom } = await view();
  const { shown, texts } = await page.evaluate(() => {
    const { map, options } = (
      window as unknown as {
        streets: {
          map: { shown: { center: [number, number]; zoom: number } };
          options: { style: { layers: { layout: Record<string, unknown> }[] } };
        };
      }
    ).streets;
    return {
      shown: map.shown,
      texts: options.style.layers.map(({ layout }) => layout['text-field']),
    };
  });
  expect(shown).toEqual({ center: [longitude, latitude], zoom });
  expect(texts).toEqual([
    ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']],
    '{ref}',
  ]);

  // Next time they are on; and the network is not there.
  await loseStreets(page);
  await page.reload();
  await open();
  await expect(
    page.getByText('The streets don’t come now. Everything else works.'),
  ).toBeVisible();
  await expect(page.locator('[data-map-photos="3"]')).toBeAttached();
  await show('No place');
  await cell('kept-00029')
    .locator('[data-photo-press]')
    .click({ modifiers: ['ControlOrMeta'] });
  await page.getByRole('button', { name: 'Place 1 photo' }).click();
  await map.click({ position: { x: 200, y: 300 } });
  await expect(page.getByText('1 photo is placed')).toBeVisible();
  await dragFiles(map, [gpxFile('walk.gpx', SEOUL, '2026-01-29T15:00:00Z')]);
  await expect(
    page.getByRole('region', { name: 'Place by a track' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  // Back: they come by themselves. Off: gone for good.
  await stubStreets(page);
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.locator('[data-map-streets="shown"]')).toBeAttached();
  await page.getByRole('button', { name: 'Streets', exact: true }).click();
  await expect(page.locator('[data-street]')).toHaveCount(0);
  await page.reload();
  await open();
  await expect(listed).toBeVisible();
  expect(await asked()).toBe(0);
});

test('the map fits a small window, in Korean and in the dark', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const { open } = await withMap(page, 30, PLACES);
  await open();
  await page.getByRole('button', { name: 'Keep this place…' }).click();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the map in a small window');
  await page.goto('/ko');
  await page.getByRole('button', { name: '지도', exact: true }).click();
  await expect(page.getByRole('application', { name: '지도' })).toBeVisible();
  await expect(page.getByRole('button', { name: /장소 없음/ })).toBeVisible();
  await expectNoCutText(page, 'the map in Korean');
});

test('the page never leaves the map as the wheel turns on it', async ({
  page,
}) => {
  const { open, map } = await withMap(page, 60, PLACES);
  await open();
  const top = () =>
    page.evaluate(() => document.querySelector('.home-scroll')?.scrollTop);
  const was = await top();
  await map.hover();
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(200);
  expect(await top()).toBe(was);
});
