import { expect, test } from '../fixtures';

test('on a phone, the app at work keeps its words below the picture', async ({
  page,
}) => {
  await page.goto('/');
  const request = page.locator('[data-glide="request"]').first();
  await request.scrollIntoViewIfNeeded();
  await expect(request).toBeVisible();
  // The box the pictures are drawn in ends above the request's first line.
  const picture = page
    .locator('img.object-contain')
    .first()
    .locator('xpath=..');
  const drawn = await picture.boundingBox();
  const words = await request.boundingBox();
  expect(drawn).not.toBeNull();
  expect(words).not.toBeNull();
  expect((drawn?.y ?? 0) + (drawn?.height ?? 0)).toBeLessThanOrEqual(
    words?.y ?? 0,
  );
});
