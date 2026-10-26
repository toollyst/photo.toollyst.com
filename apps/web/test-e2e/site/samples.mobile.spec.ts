import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

test('a replay fits a phone, the widest picture too', async ({ page }) => {
  for (const id of ['magazine-spread', 'shop-listing']) {
    await page.goto(`/samples/${id}`);
    await expect(page.getByRole('region', { name: 'Replay' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, id);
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
