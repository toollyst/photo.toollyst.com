import type { Page } from '@playwright/test';

import { expect, test, ui } from '../fixtures';

/*
 * Pictures never show half ready. Opening a Recent work: until its layers
 * are calculated the stage shows how it ended up (the work's picture),
 * never the bare photo and then each step as it comes in.
 */

type Seen = { pictures: string[][]; stop: boolean };

/** Starts noting, every frame, the pictures the stage shows (not those kept behind). */
async function watchStage(page: Page) {
  await page.evaluate(() => {
    const seen: Seen = { pictures: [], stop: false };
    (window as unknown as { __stage: Seen }).__stage = seen;
    requestAnimationFrame(function tick() {
      const stage = document.querySelector('[data-stage]');
      if (stage) {
        seen.pictures.push(
          [
            ...stage.querySelectorAll(
              'img:not([aria-hidden]), canvas[role="img"]',
            ),
          ]
            .filter((each) => each.getAttribute('alt') !== '')
            .map((each) =>
              each instanceof HTMLImageElement
                ? `img:${each.src.startsWith('blob:') ? 'blob' : 'cdn'}:${each.naturalWidth}`
                : 'frame',
            ),
        );
      }
      if (!seen.stop) requestAnimationFrame(tick);
    });
  });
}

async function stopWatching(page: Page) {
  return page.evaluate(() => {
    const { __stage } = window as unknown as { __stage: Seen };
    __stage.stop = true;
    return __stage.pictures;
  });
}

test('a Recent work shows its thumbnail until its layers are calculated', async ({
  page,
}) => {
  const { newCanvas, recent, layerRows, topBar } = ui(page);
  await page.goto('/');
  await newCanvas.click();
  const dialog = page.getByRole('dialog', { name: 'New canvas' });
  await dialog.getByRole('button', { name: /^Custom/ }).click();
  await dialog.getByLabel('Width (px)').fill('640');
  await dialog.getByLabel('Height (px)').fill('480');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(ui(page).editor).toBeVisible();
  await expect(layerRows).toHaveCount(1);
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);
  // Kept, thumbnail and all.
  await page.waitForTimeout(1500);
  await topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(recent.getByRole('listitem')).toHaveCount(1);

  await page.reload();
  await watchStage(page);
  await recent.getByRole('button').first().click();
  await expect(layerRows).toHaveCount(2);
  await expect(page.locator('[data-stage]')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await page.waitForTimeout(500);
  const pictures = await stopWatching(page);
  // Only the work's thumbnail (smaller than the canvas); the blank canvas
  // itself (640 px wide) never shows.
  const shown = pictures.flat().filter((each) => each.startsWith('img:blob'));
  expect(shown.length).toBeGreaterThan(0);
  expect(shown).not.toContain('img:blob:640');
  expect(pictures.at(-1)).toEqual(['frame']);
});
