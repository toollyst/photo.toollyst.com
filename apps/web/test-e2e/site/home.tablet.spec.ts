import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/** Scrolls `fraction` (0–1) of the way through the layer story. */
const scrollStory = (page: Page, fraction: number) =>
  page.locator('section[data-part]').evaluate((story, along) => {
    const top = story.getBoundingClientRect().top + window.scrollY;
    const run = (story as HTMLElement).offsetHeight - window.innerHeight;
    window.scrollTo(0, top + along * run);
  }, fraction);

test('on a tablet, the story’s picture is on top, the step under it beside every step', async ({
  page,
}) => {
  await page.goto('/');
  await scrollStory(page, 0.55);
  const words = page.locator('section[data-part] li.visible');
  await expect(words).toHaveCount(1);
  await expect(
    words.getByRole('heading', { level: 3, name: 'Glow at the horizon' }),
  ).toBeVisible();
  // The map of the steps, this one lit.
  const map = page.locator('section[data-part] ol[aria-hidden]').filter({
    hasText: 'Open the house',
  });
  await expect(map).toBeVisible();
  await expect(map.locator('li')).toHaveCount(7);
  await expect(map.locator('li.bg-accent')).toHaveText(/Glow at the horizon/);
  const [told, beside, stack] = [
    await words.boundingBox(),
    await map.boundingBox(),
    await page.locator('[data-stack] > div').first().boundingBox(),
  ];
  if (!told || !beside || !stack) throw new Error('no words, map or picture');
  expect(stack.y + stack.height).toBeLessThanOrEqual(told.y + 1);
  expect(told.x + told.width).toBeLessThanOrEqual(beside.x + 1);
  expect(told.y + told.height).toBeLessThanOrEqual(
    page.viewportSize()?.height ?? 0,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('on a tablet, the two ways stand side by side, one layer deep', async ({
  page,
}) => {
  await page.goto('/');
  const ways = page.getByRole('region', {
    name: 'Your hands or your words. The same layers.',
  });
  const hand = ways.getByRole('heading', { level: 3, name: 'By hand' });
  const say = ways.getByRole('heading', { level: 3, name: 'Or just say it' });
  await hand.scrollIntoViewIfNeeded();
  await expect(hand).toBeVisible();
  await expect(say).toBeVisible();
  await expect(ways.getByRole('button', { name: 'By hand' })).toBeHidden();
  const [left, right] = [await hand.boundingBox(), await say.boundingBox()];
  if (!left || !right) throw new Error('no ways');
  expect(Math.abs(left.y - right.y)).toBeLessThan(1);
  expect(left.x + left.width).toBeLessThan(right.x);
  // No card around them: the pictures of the app are the only panels.
  const card = await hand
    .locator('xpath=ancestor::div[contains(@class, "content-start")][1]')
    .evaluate((element) => getComputedStyle(element).borderTopWidth);
  expect(card).toBe('0px');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('on a tablet, a chapter shows its picture first, the request folded under it', async ({
  page,
}) => {
  await page.goto('/');
  const many = page.getByRole('region', {
    name: 'One look across every shot.',
  });
  const fold = many.getByRole('button', { name: 'The request' });
  await fold.scrollIntoViewIfNeeded();
  const [frame, button] = [
    await many
      .getByRole('slider', { name: 'Before and after' })
      .locator('..')
      .boundingBox(),
    await fold.boundingBox(),
  ];
  if (!frame || !button) throw new Error('no picture or request');
  expect(frame.y + frame.height).toBeLessThanOrEqual(button.y + 1);
  const quote = many.getByText(/^“I sell handmade mugs/);
  await expect(quote).toBeHidden();
  await fold.click();
  await expect(quote).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
