import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { focusBackUnder, stepsOf } from './sample-page';

test('a sample fits a phone, the widest picture and the longest words too', async ({
  page,
}) => {
  for (const path of [
    '/samples/magazine-spread',
    '/samples/shop-listing',
    '/samples/dusk-house',
    '/ko/samples/dusk-house',
    '/ko/samples/noodle-pattern',
  ]) {
    await page.goto(path);
    await expect(stepsOf(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, path);
  }
  await page.goto('/');
  // The wall of every sample at the end stays inside the page.
  const wall = page.getByRole('region', {
    name: 'All made in the app. To be continued.',
  });
  await wall.scrollIntoViewIfNeeded();
  await expect(
    wall.getByRole('link', { name: 'A 3D esports logo' }),
  ).toBeAttached();
  await expectNoHorizontalOverflow(page);
});

/** The cards' columns: one list, in columns. */
const columns = (page: Page) =>
  page
    .getByRole('region', { name: '22 samples' })
    .getByRole('list')
    .evaluate((list) => Number(getComputedStyle(list).columnCount));

test('on a phone, the samples are two columns, the kinds a lane over them', async ({
  page,
}) => {
  await page.goto('/samples');
  await expect.poll(() => columns(page)).toBe(2);
  // Replay and Surprise me side by side under the big one.
  const [replay, surprise] = [
    await page.getByRole('link', { name: 'Replay' }).boundingBox(),
    await page
      .getByRole('button', { name: 'Surprise me' })
      .filter({ visible: true })
      .boundingBox(),
  ];
  if (!replay || !surprise) throw new Error('no buttons');
  expect(Math.abs(replay.y - surprise.y)).toBeLessThan(2);
  // The kinds run on sideways.
  const kinds = page.getByRole('group', { name: 'Show' }).filter({
    visible: true,
  });
  await expect(kinds).toHaveCount(1);
  expect(
    await kinds.evaluate((lane) => lane.scrollWidth > lane.clientWidth),
  ).toBe(true);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('on a phone, the picture is a band over the cards that stays at the top', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  const steps = page.getByRole('region', {
    name: 'Step by step. Each one a layer.',
  });
  const tag = steps.getByText(/^Step \d+ \/ \d+$/);
  await steps.getByRole('listitem').nth(9).scrollIntoViewIfNeeded();
  const band = await tag.boundingBox();
  if (!band) throw new Error('no band');
  expect(band.y).toBeGreaterThan(0);
  expect(band.y).toBeLessThan(400);
  // A card under it, tapped, is the picture's step.
  await steps.getByRole('button', { name: /^10/ }).tap();
  await expect(tag).toHaveText('Step 10 / 12');
  // The samples after it are a lane to swipe, inside the page.
  const lane = page
    .getByRole('region', { name: 'More samples' })
    .getByRole('list');
  await lane.scrollIntoViewIfNeeded();
  expect(
    await lane.evaluate((list) => list.scrollWidth > list.clientWidth),
  ).toBe(true);
  await expectNoHorizontalOverflow(page);
});

test('on a phone, a card reached by the keys is not under the band', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  expect(await focusBackUnder(page, 4)).toBeGreaterThanOrEqual(0);
});
