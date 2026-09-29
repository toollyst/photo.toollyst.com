import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  photo,
  stubCutoutModel,
  test,
  ui,
} from './fixtures';

/** RGBA of the finished output at its left and right edge, halfway down. */
async function outputEdges(page: Page) {
  const { canvas } = ui(page);
  await expect(
    canvas.getByText(
      /Recalculating|Loading the background|Finding the subject/,
    ),
  ).toHaveCount(0, { timeout: 10_000 });
  const image = canvas.locator('img[alt$="Output"]').first();
  await expect(image).toBeVisible();
  return image.evaluate(async (img: HTMLImageElement) => {
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(bitmap, 0, 0);
    const y = Math.floor(bitmap.height / 2);
    const at = (x: number) => [...context.getImageData(x, y, 1, 1).data];
    return { left: at(4), right: at(bitmap.width - 4) };
  });
}

test('removing the background keeps the subject on a transparent PNG', async ({
  page,
}) => {
  await stubCutoutModel(page, { delay: 1500 });
  await page.goto('/');
  const { toolsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('product.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Remove Background' }).click();
  // The first run says what it is waiting for.
  await expect(canvas).toContainText('Loading the background remover…');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const { left, right } = await outputEdges(page);
  await expect(canvas).toContainText('PNG');
  expect(left[3]).toBe(255);
  expect(right[3]).toBe(0);
});

test('a color background saves an opaque JPEG', async ({ page }) => {
  await stubCutoutModel(page);
  await page.goto('/tools/change-background-color');
  const { stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('product.png', 320, 200)]);
  await expect(stepsPanel).toContainText('Change Background Color');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const { left, right } = await outputEdges(page);
  await expect(canvas).toContainText('JPEG');
  // The photo is orange: the subject keeps it, the background turns white.
  expect(left[0] - left[2]).toBeGreaterThan(100);
  expect(right.slice(0, 3).every((value) => value > 245)).toBe(true);
});

test('blurring the background keeps the photo’s size and format', async ({
  page,
}) => {
  await stubCutoutModel(page);
  await page.goto('/');
  const { toolsPanel, stepsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('portrait.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Blur Background' }).click();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const { right } = await outputEdges(page);
  await expect(canvas).toContainText('320×200');
  expect(right[3]).toBe(255);
});

test('a failed model download is shown on the step', async ({ page }) => {
  await stubCutoutModel(page, { fail: true });
  await page.goto('/');
  const { toolsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('product.png', 320, 200)]);
  await toolsPanel.getByRole('button', { name: 'Remove Background' }).click();
  await expect(canvas).toContainText(
    'Couldn’t load the background remover. Check your connection and try again.',
  );
});
