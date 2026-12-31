import type { Page } from '@playwright/test';
import { expect, test, ui } from '../fixtures';
import { areaStage } from '../selection/area-draw';
import {
  areaTool,
  hover,
  openThings,
  paintedThere,
  picks,
  press,
  readThere,
  takeFinder,
} from '../selection/find';
import { maskOf, selectedNow } from '../selection/selection';
import { THINGS } from '../things';

/*
 * A finder whose model failed, and one that finds people but not the part
 * asked for (docs/build/items/S-21.md left the three to S-22): said at
 * once, tried again with the tool still in hand.
 */

const failedCard = (page: Page) =>
  ui(page).editor.locator('[data-failed-card]');
const again = async (page: Page) => {
  await failedCard(page).getByRole('button', { name: 'Try again' }).click();
  await expect(failedCard(page)).toHaveCount(0);
};

test('things: after Try again what a press would select is painted, the tool never put down', async ({
  page,
}) => {
  const models = await openThings(page, { fail: ['encoder'] });
  await takeFinder(page, 'select-object');
  await press(page, THINGS.ball.at);
  await expect(failedCard(page)).toBeVisible();
  models.failing([]);
  await picks(page, () => again(page));
  expect((await selectedNow(page))?.shapes).toContain('object');
  await expect(areaTool(page, 'select-object')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await readThere(page);
  await hover(page, THINGS.box.at);
  await paintedThere(page);
});

test('depth: that its model fails is said as the tool is taken; tried again, its handles paint and pick', async ({
  page,
}) => {
  const models = await openThings(page, { fail: ['depth'] });
  await takeFinder(page, 'depth-range');
  await expect(failedCard(page)).toBeVisible();
  expect(await selectedNow(page)).toBeUndefined();
  models.failing([]);
  await again(page);
  await expect(areaStage(page)).toBeVisible();
  await readThere(page);
  await press(page, THINGS.box.at);
  await expect
    .poll(async () => (await selectedNow(page))?.shapes)
    .toContain('depth');
});

test('people who are there without the part asked for: it is the part that is missing, and nothing changes', async ({
  page,
}) => {
  await openThings(page);
  await takeFinder(page, 'select-people');
  await readThere(page);
  await press(page, THINGS.shirt.at);
  await expect
    .poll(async () => (await selectedNow(page))?.shapes)
    .toContain('people');
  const before = await maskOf(page);
  await ui(page).column.locator('[data-part="teeth"]').click();
  await expect(
    page.getByText('That part of them was not found').first(),
  ).toBeVisible();
  expect((await maskOf(page))?.digest).toBe(before?.digest);
});
