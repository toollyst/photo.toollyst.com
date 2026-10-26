import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { holdPictures } from './pictures';

/** Scrolls `fraction` (0–1) of the way through the layer story. */
const scrollStory = (page: Page, fraction: number) =>
  page.locator('section[data-part]').evaluate((story, along) => {
    const top = story.getBoundingClientRect().top + window.scrollY;
    const run = (story as HTMLElement).offsetHeight - window.innerHeight;
    window.scrollTo(0, top + along * run);
  }, fraction);

test('on a phone, the story’s picture runs edge to edge on top, its words under it', async ({
  page,
}) => {
  await page.goto('/');
  await scrollStory(page, 0.5);
  const words = page.locator('section[data-part] li.visible');
  await expect(words).toHaveCount(1);
  const [told, stack] = [
    await words.boundingBox(),
    await page.locator('[data-stack] > div').first().boundingBox(),
  ];
  if (!told || !stack) throw new Error('no words or picture');
  const width = page.viewportSize()?.width ?? 0;
  expect(stack.x).toBeLessThanOrEqual(0.5);
  expect(stack.width).toBeGreaterThanOrEqual(width - 1);
  expect(stack.y + stack.height).toBeLessThanOrEqual(told.y + 1);
  expect(told.y + told.height).toBeLessThanOrEqual(
    page.viewportSize()?.height ?? 0,
  );
  await expectNoHorizontalOverflow(page);
});

test('on a phone, the story asks for each layer’s picture a little before its step', async ({
  page,
}) => {
  const pictures = await holdPictures(page, 'dusk-house');
  pictures.letGo();
  await page.goto('/');
  const asked = () => [...new Set(pictures.asked)].sort();
  // The finished picture, then the next two the story shows; no more.
  await expect.poll(asked).toEqual(['01.webp', '03.webp', '08.webp']);
  await expect(
    page.locator('[data-stack] > div').first().locator('img'),
  ).toHaveCount(3);
  // Two steps in, the two after them.
  await scrollStory(page, 0.36);
  await expect(page.getByText('Step 2 of 7')).toBeVisible();
  await expect
    .poll(asked)
    .toEqual(['01.webp', '03.webp', '04.webp', '05.webp', '08.webp']);
  // By the end, every layer's: the seven planes (the sample's nine steps
  // less the sky opened into a later layer and the check). The check's
  // picture, 09, is the finished one the cards below show, lazily, as the
  // story's end brings them near: not the story's.
  await scrollStory(page, 0.99);
  const planes = [
    '01.webp',
    '03.webp',
    '04.webp',
    '05.webp',
    '06.webp',
    '07.webp',
    '08.webp',
  ];
  await expect
    .poll(() =>
      page
        .locator('[data-stack] > div')
        .first()
        .locator('img')
        .evaluateAll((all) =>
          all
            .map((img) =>
              new URL((img as HTMLImageElement).src).pathname.split('/').pop(),
            )
            .sort(),
        ),
    )
    .toEqual(planes);
  await expect.poll(asked).toEqual(expect.arrayContaining(planes));
});

test('on a phone, the first screen has one download, the bar’s', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Coming soon', exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator('section[data-part]')
      .getByRole('button', { name: 'Coming soon for Mac and Windows' }),
  ).toBeHidden();
});

test('on a phone, the two ways take turns', async ({ page }) => {
  await page.goto('/');
  const ways = page.getByRole('region', {
    name: 'Your hands or your words. The same layers.',
  });
  const hand = ways.getByText('Every setting is there to open.');
  const say = ways.getByText('Tell the AI what you want.');
  const pick = ways.getByRole('button', { name: 'Or just say it' });
  await pick.scrollIntoViewIfNeeded();
  await expect(hand).toBeVisible();
  await expect(say).toBeHidden();
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await expect(say).toBeVisible();
  await expect(hand).toBeHidden();
  await ways.getByRole('button', { name: 'By hand' }).click();
  await expect(hand).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('on a phone, a chapter shows its picture first, edge to edge, the request folded under it', async ({
  page,
}) => {
  await page.goto('/');
  const photos = page.getByRole('region', {
    name: 'Retouch, relight, remove. Just ask.',
  });
  const picture = photos.getByRole('slider', { name: 'Before and after' });
  const fold = photos.getByRole('button', { name: 'The request' });
  await fold.scrollIntoViewIfNeeded();
  const quote = photos.getByText(/^“Our travel campaign/);
  await expect(quote).toBeHidden();
  const [frame, button] = [
    await picture.locator('..').boundingBox(),
    await fold.boundingBox(),
  ];
  if (!frame || !button) throw new Error('no picture or request');
  expect(frame.x).toBeLessThanOrEqual(0.5);
  expect(frame.width).toBeGreaterThanOrEqual(
    (page.viewportSize()?.width ?? 0) - 1,
  );
  expect(frame.y + frame.height).toBeLessThanOrEqual(button.y + 1);
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(quote).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
