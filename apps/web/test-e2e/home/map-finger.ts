import { expect, type Page } from '@playwright/test';

import { expectNoCutText, expectNoHorizontalOverflow } from '../fixtures';
import { infoOf } from './library';
import { hold } from './library-finger';
import { BUSAN, gpxFile, mapOf, SEOUL, underPage, withMap } from './placed';

/** Home's map by a finger: photos picked and put on it, two fingers to go nearer, a track, a place. */
export async function mapByFinger(page: Page) {
  await withMap(page, 30, { 0: SEOUL, 1: BUSAN });
  const { map, cell, show, view } = mapOf(page);
  await page.getByRole('button', { name: 'Collections and keywords' }).tap();
  await page.getByRole('button', { name: 'Map', exact: true }).tap();
  await expect(map).toBeInViewport({ ratio: 0.9 });
  const fits = async (where: string) => {
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, where);
  };
  await fits('the map by finger');

  await show('No place');
  await hold(page, cell('kept-00029'));
  await cell('kept-00028').tap();
  await page.getByRole('button', { name: 'Place 2 photos' }).tap();
  const box = await map.boundingBox();
  if (!box) throw new Error('no map');
  const at = { x: box.x + box.width * 0.45, y: box.y + box.height * 0.55 };
  const place = await underPage(page, at.x, at.y);
  await page.touchscreen.tap(at.x, at.y);
  await expect(page.getByText('2 photos are placed')).toBeVisible();
  await expect
    .poll(async () => {
      const said = (await infoOf(page, 'kept-00028'))?.location as
        | typeof place
        | undefined;
      return (
        !!said &&
        Math.abs(said.longitude - place.longitude) <
          (2 * 360) / (512 * 2 ** (await view()).zoom)
      );
    })
    .toBe(true);

  // Two fingers apart: twice as near, what is between them there still.
  const { zoom } = await view();
  const touch = await page.context().newCDPSession(page);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const fingers = (apart: number) => [
    { x: middle.x - apart, y: middle.y, id: 1 },
    { x: middle.x + apart, y: middle.y, id: 2 },
  ];
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: fingers(30),
  });
  for (const apart of [40, 50, 60]) {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: fingers(apart),
    });
  }
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await expect
    .poll(async () => Math.round(((await view()).zoom - zoom) * 10) / 10)
    .toBe(1);

  await page.getByRole('button', { name: 'Keep this place…' }).tap();
  const card = page.getByRole('region', { name: 'Keep this place' });
  await expect(card).toBeVisible();
  await fits('keeping a place by finger');
  await card.getByLabel('Name').fill('By the sea');
  await card.getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByText('By the sea is kept')).toBeVisible();

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Place by a track (GPX)…' }).tap();
  await (await chooser).setFiles([
    gpxFile('walk.gpx', SEOUL, '2026-01-29T15:00:00Z'),
  ]);
  const track = page.getByRole('region', { name: 'Place by a track' });
  await expect(track).toBeVisible();
  await fits('a track by finger');
  // Narrower than both need beside each other: under the map, not over it.
  const [mapBox, trackBox] = [
    await map.boundingBox(),
    await track.boundingBox(),
  ];
  expect(trackBox?.y ?? 0).toBeGreaterThanOrEqual(
    (mapBox?.y ?? 0) + (mapBox?.height ?? 0),
  );
}
