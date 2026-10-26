import type { Locator } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/*
 * The home on a phone (the design canvas, 930-M): not the computer's page
 * narrowed but its sections laid out again for a hand.
 */

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not on the page');
  return found;
};

test('on a phone, the first screen is the title, the cover, its layers in a lane, then the words', async ({
  page,
}) => {
  await page.goto('/');
  const title = await box(page.getByRole('heading', { level: 1 }));
  const cover = await box(page.locator('[data-stack]'));
  const layers = page.getByRole('group', { name: 'The layers' });
  const lane = await box(layers);
  const words = await box(
    page.getByText(/^A photo editor and design app with layers/),
  );
  expect(title.y + title.height).toBeLessThanOrEqual(cover.y + 1);
  expect(cover.y + cover.height).toBeLessThanOrEqual(lane.y + 1);
  expect(lane.y + lane.height).toBeLessThanOrEqual(words.y + 1);
  // The layers run on sideways, a finger's swipe away.
  const sideways = await layers
    .getByRole('button')
    .first()
    .locator('..')
    .evaluate((row) => row.scrollWidth > row.clientWidth);
  expect(sideways).toBe(true);
  // The bar keeps the download in short; the first screen's is under the words.
  await expect(
    page.getByRole('button', { name: 'Coming soon', exact: true }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('on a phone, the layer tapped in the lane shows on the cover', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const two = page
    .getByRole('group', { name: 'The layers' })
    .getByRole('button', { name: /^Square/ });
  await two.click();
  await expect(two).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-stack]')).toContainText('Layer 02 / 8');
});

test('on a phone, the photos to match are a hand of cards with a switch', async ({
  page,
}) => {
  await page.goto('/');
  const many = page.getByRole('region', {
    name: 'One look across every shot.',
  });
  // The wide sheet doesn't fit a phone: its photos are dealt as cards.
  await expect(
    many.getByRole('slider', { name: 'Before and after' }),
  ).toBeHidden();
  const sides = many.getByRole('group', { name: 'Before and after' });
  await sides.scrollIntoViewIfNeeded();
  await expect(sides).toBeVisible();
  await expect(many.getByRole('img', { name: /, After$/ })).toHaveCount(3);
  await sides.getByRole('button', { name: 'Before' }).click();
  await expect(sides.getByRole('button', { name: 'Before' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(many.getByRole('img', { name: /, Before$/ })).toHaveCount(3);
  await expect(many.getByRole('img', { name: /, After$/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test('on a phone, the ad keeps its own shape, edge to edge of the page’s room', async ({
  page,
}) => {
  await page.goto('/');
  const frame = await box(
    page
      .getByRole('region', { name: 'Light the room. Keep the bottle.' })
      .getByRole('slider', { name: 'Before and after' })
      .locator('..'),
  );
  // Whole, not cut: the headline beside the bottle stays in.
  expect(frame.width / frame.height).toBeCloseTo(2160 / 1440, 1);
  expect(frame.width).toBeGreaterThan((page.viewportSize()?.width ?? 0) - 40);
});
