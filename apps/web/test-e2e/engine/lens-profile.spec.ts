import { LENSFUN_CONTAX } from '@photo/engine/testing';
import { pixelPng } from '@photo/test-assets';
import { arwWithLens } from '@photo/test-assets/raw-lens';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  cornerOf,
  lineOf,
  pocketPhoto,
  STRAIGHT,
} from '../photo/lens/raw-lens';
import {
  call,
  colorsAt,
  newCanvas,
  openImage,
  standInLibRaw,
  start,
} from './agent';

/*
 * Lightroom's Enable Profile Corrections: a lens's measured profile from
 * lensfun's database (one real file here, the others not there) on the
 * photo's own Lens correction. The profile's numbers are checked in the
 * engine's Vitest; here the window finds the lens and the worker draws it.
 */

/** lensfun's files: Contax's as served, the rest broken (as when offline). */
async function lensDatabase(page: Page) {
  await page.route('https://cdn.jsdelivr.net/gh/lensfun/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/xml',
      body: route.request().url().endsWith('/contax.xml') ? LENSFUN_CONTAX : '',
    }),
  );
}

const lens = (action: string, name: string | null = null) => ({
  photoId: null,
  to: null,
  only: null,
  action,
  lens: name ? { name } : null,
});

/** How far right of 540 px the black line's middle is, on a 600 px row. */
async function lineAt(page: Page) {
  const xs = Array.from({ length: 31 }, (_, i) => 525 + i);
  const colors = await colorsAt(
    page,
    xs.map((x) => [(x + 0.5) / 600, 0.5]),
  );
  const dark = xs.filter((_, i) => colors[i][0] < 100);
  return dark.length ? (dark[0] + dark[dark.length - 1]) / 2 - 540 : null;
}

test('a named lens’s profile undoes its distortion, and comes off again', async ({
  page,
}) => {
  await lensDatabase(page);
  await start(page);
  // A photo of a black line 4 px wide, 538–542 px across: the profile
  // corrects the photo, under any layers.
  await openImage(page, {
    name: 'line.png',
    mimeType: 'image/png',
    buffer: pixelPng(600, 400, (x) =>
      x >= 538 && x < 542 ? [0, 0, 0] : [255, 255, 255],
    ),
  });
  expect(Math.abs((await lineAt(page)) ?? 99)).toBeLessThan(1);

  expect(
    (await call(page, 'copy_to_all_photos', lens('find_lens', 'Distagon')))
      .lenses,
  ).toEqual([
    'Contax Zeiss 21mm f/2.8 Distagon',
    'Contax Zeiss 28mm f/2.8 Distagon',
  ]);

  const put = await call(
    page,
    'copy_to_all_photos',
    lens('lens_profile', 'Zeiss 21mm f/2.8 Distagon'),
  );
  expect(put.photos).toEqual([
    expect.objectContaining({ lens: 'Contax Zeiss 21mm f/2.8 Distagon' }),
  ]);
  // Its barrel undone: what was drawn near the edge goes out to it.
  const moved = await lineAt(page);
  expect(moved).not.toBeNull();
  expect(moved).toBeGreaterThan(3);

  await call(page, 'copy_to_all_photos', lens('lens_off'));
  expect(Math.abs((await lineAt(page)) ?? 99)).toBeLessThan(1);
});

test('says so when the lens has no profile', async ({ page }) => {
  await lensDatabase(page);
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const put = await call(
    page,
    'copy_to_all_photos',
    lens('lens_profile', 'Nope 50mm f/1.4'),
  );
  expect(put.photos).toEqual([
    expect.objectContaining({
      skipped: 'There is no profile for this lens yet.',
    }),
  ]);
});

test('a RAW’s own file tells an agent of its lens', async ({ page }) => {
  await lensDatabase(page);
  await start(page);
  const id = await openImage(page, await pocketPhoto(page));
  const put = await call(page, 'copy_to_all_photos', {
    ...lens('lens_profile'),
    photoId: id,
    to: [id],
  });
  expect(put.photos).toEqual([
    expect.objectContaining({ byItsFile: ['distortion', 'vignetting'] }),
  ]);
  expect(Math.abs((await lineOf(page)) - STRAIGHT)).toBeLessThan(1);
  expect(Math.abs(await cornerOf(page))).toBeLessThan(3);
});

test('a RAW its camera evened is not evened again', async ({ page }) => {
  await lensDatabase(page);
  await start(page);
  const even = new Array<number>(60 * 40 * 3).fill(18000);
  await standInLibRaw(page, 60, 40, even);
  const id = await openImage(page, {
    name: 'DSC0001.ARW',
    mimeType: 'image/x-raw',
    buffer: Buffer.from(
      arwWithLens({
        bend: [0, 10, 40, 90, 160, 250, 360, 490, 640, 810, 1000],
        evened: true,
        size: [60, 40],
      }),
    ),
  });
  const put = await call(page, 'copy_to_all_photos', {
    ...lens('lens_profile'),
    photoId: id,
    to: [id],
  });
  expect(put.photos).toEqual([
    expect.objectContaining({
      byItsFile: ['distortion'],
      cameraUndid: ['vignetting'],
    }),
  ]);
});
