import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';

// The wall at the home's end drifts on under its last words and Download,
// and stops only for a sample's picture under the mouse or the keyboard's
// focus, so the one to pick holds still (user 2026-10-26).

const WALL = '[aria-labelledby="home-start"]';

/** Whether the first row's drift is running, and where it is now. */
const driftOf = (page: Page) =>
  page
    .locator(`${WALL} .site-wall-row`)
    .first()
    .evaluate((row) => ({
      state: row.getAnimations()[0]?.playState,
      at: getComputedStyle(row).transform,
    }));

/**
 * Brings the wall into the window, the mouse on its last words (anywhere
 * else on the wall may be a picture: the rows are tilted under it all).
 */
async function openWall(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.locator(WALL).scrollIntoViewIfNeeded();
  const words = await page
    .locator(WALL)
    .getByRole('heading', { level: 2 })
    .boundingBox();
  if (!words) throw new Error('no last words');
  await page.mouse.move(words.x + words.width / 2, words.y + words.height / 2);
}

test('the wall drifts on under its last words', async ({ page }) => {
  await openWall(page);
  expect((await driftOf(page)).state).toBe('running');
  const before = (await driftOf(page)).at;
  await expect.poll(async () => (await driftOf(page)).at).not.toBe(before);
});

test('a sample’s picture under the mouse stops the wall', async ({ page }) => {
  await openWall(page);
  // A picture the mouse can reach: one whose middle isn't under the words.
  const point = await page.locator(WALL).evaluate((wall) => {
    for (const link of wall.querySelectorAll('.site-wall-row a')) {
      const box = link.getBoundingClientRect();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) continue;
      if (link.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    return null;
  });
  if (!point) throw new Error('no picture in reach');
  await page.mouse.move(point.x, point.y);
  await expect.poll(async () => (await driftOf(page)).state).toBe('paused');
});

test('a sample’s picture in the keyboard’s focus stops the wall', async ({
  page,
}) => {
  await openWall(page);
  expect((await driftOf(page)).state).toBe('running');
  // The wall's first picture follows the last question.
  await page.locator('#questions summary').last().focus();
  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(
      () => !!document.activeElement?.closest('.site-wall-row'),
    ),
  ).toBe(true);
  await expect.poll(async () => (await driftOf(page)).state).toBe('paused');
});
