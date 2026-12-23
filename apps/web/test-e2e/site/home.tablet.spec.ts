import type { Locator, Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/*
 * The home and the samples on a tablet held upright (the design canvas,
 * 930-T and 940-T): their sections laid out again, not the computer's
 * narrowed.
 */

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not on the page');
  return found;
};

/** The cards' columns on the samples page: one list, in columns. */
const columns = (page: Page) =>
  page
    .getByRole('region', { name: '22 samples' })
    .getByRole('list')
    .evaluate((list) => Number(getComputedStyle(list).columnCount));

test('on a tablet, the title and the cover stand side by side, the layers a strip under them', async ({
  page,
}) => {
  await page.goto('/');
  const title = await box(page.getByRole('heading', { level: 1 }));
  const cover = await box(page.locator('[data-stack]'));
  expect(title.x + title.width).toBeLessThanOrEqual(cover.x + 1);
  // Every layer in one row, under both.
  const layers = page
    .getByRole('group', { name: 'The layers' })
    .getByRole('button');
  await expect(layers).toHaveCount(8);
  const tops = new Set(
    (await layers.evaluateAll((all) =>
      all.map((each) => Math.round(each.getBoundingClientRect().top / 10)),
    )) as number[],
  );
  expect(tops.size).toBe(1);
  const strip = await box(layers.first());
  expect(strip.y).toBeGreaterThanOrEqual(cover.y + cover.height - 1);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('on a tablet, the samples are three columns with their kinds over them', async ({
  page,
}) => {
  await page.goto('/samples');
  await expect.poll(() => columns(page)).toBe(3);
  const kinds = page.getByRole('group', { name: 'Show' }).filter({
    visible: true,
  });
  await expect(kinds).toHaveCount(1);
  const [over, first] = [
    await box(kinds),
    await box(page.getByRole('link', { name: /^A listing photo at dusk/ })),
  ];
  expect(over.y + over.height).toBeLessThanOrEqual(first.y + 1);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});
