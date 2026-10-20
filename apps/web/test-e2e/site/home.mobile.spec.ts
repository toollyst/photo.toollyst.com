import { expect, test } from '../fixtures';

test('on a phone, the app at work keeps the request above the picture and its words below', async ({
  page,
}) => {
  await page.goto('/');
  const window = page.locator('.site-window-settle');
  const request = window.locator('figure');
  await request.scrollIntoViewIfNeeded();
  await expect(request).toBeVisible();
  await expect(request).toContainText('The request');
  const words = window.locator('[data-glide="say"]').first();
  await expect(words).toBeVisible();
  // The box the pictures are drawn in sits between the request and the
  // AI's first line.
  const picture = window
    .locator('img.object-contain')
    .first()
    .locator('xpath=..');
  const drawn = await picture.boundingBox();
  const asked = await request.boundingBox();
  const said = await words.boundingBox();
  expect(drawn && asked && said).toBeTruthy();
  if (!drawn || !asked || !said) return;
  expect(asked.y + asked.height).toBeLessThanOrEqual(drawn.y);
  expect(drawn.y + drawn.height).toBeLessThanOrEqual(said.y);
});
