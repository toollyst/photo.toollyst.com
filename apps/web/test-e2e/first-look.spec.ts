import type { Page } from '@playwright/test';

import { expect, test, ui } from './fixtures';
import { buildSamples, serveSamples } from './samples';

/*
 * Pictures never show half ready. Opening a sample or a Recent work: until
 * its layers are calculated the stage shows how it ended up (the sample's
 * or the work's picture), never the bare photo and then each step as it
 * comes in. A picture over the stage (a replayed step) appears only drawn.
 */

let files: Awaited<ReturnType<typeof buildSamples>>;

test.beforeAll(async ({ browser }, info) => {
  files = await buildSamples(browser, String(info.project.use.baseURL));
});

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

test('a sample shows its picture until its layers are calculated, then them', async ({
  page,
}) => {
  await serveSamples(page, [
    { id: 'beach-poster', name: 'Beach poster', made: 'ai', file: files.ai },
  ]);
  await page.goto('/');
  await watchStage(page);
  await ui(page)
    .samples.getByRole('button', { name: /^Beach poster, made with AI/ })
    .click();
  await expect(page.locator('[data-stage]')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await page.waitForTimeout(500);
  const pictures = await stopWatching(page);
  expect(pictures.length).toBeGreaterThan(0);
  // The bare photo (its file) never shows: only the sample's picture, then
  // the calculated frame.
  expect(pictures.flat().filter((each) => each.startsWith('img:blob'))).toEqual(
    [],
  );
  expect(pictures[0]).toEqual([expect.stringMatching(/^img:cdn:/)]);
  expect(pictures.at(-1)).toEqual(['frame']);
});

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

test('a replay never shows a step half drawn: no bare checkerboard', async ({
  page,
}) => {
  await serveSamples(page, [
    { id: 'beach-poster', name: 'Beach poster', made: 'ai', file: files.ai },
  ]);
  await page.goto('/');
  await ui(page)
    .samples.getByRole('button', { name: /^Beach poster, made with AI/ })
    .click();
  await expect(page.locator('[data-stage]')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  // Every frame: a checkerboard over the stage has a drawn picture on it.
  await page.evaluate(() => {
    const seen: { bare: number; frames: number; stop: boolean } = {
      bare: 0,
      frames: 0,
      stop: false,
    };
    (window as unknown as { __replay: typeof seen }).__replay = seen;
    requestAnimationFrame(function tick() {
      const over = document.querySelector(
        'section[aria-label="How it was made"]',
      );
      if (over) {
        seen.frames += 1;
        const board =
          over.matches('.bg-checkerboard') ||
          !!over.querySelector('.bg-checkerboard');
        const drawn = [...over.querySelectorAll('img')].some(
          (img) =>
            img.complete &&
            img.naturalWidth > 0 &&
            getComputedStyle(img).opacity === '1',
        );
        if (board && !drawn) seen.bare += 1;
      }
      if (!seen.stop) requestAnimationFrame(tick);
    });
  });
  await page.getByRole('button', { name: 'Watch how it was made' }).click();
  const steps = page.getByRole('group', { name: 'Steps' });
  await expect(page.getByText('Replay · 1 of 4')).toBeVisible();
  await steps.getByRole('button', { name: 'The date' }).click();
  await page.waitForTimeout(800);
  await steps.getByRole('button', { name: 'Black and white' }).click();
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const { __replay } = window as unknown as {
      __replay: { bare: number; frames: number; stop: boolean };
    };
    __replay.stop = true;
    return __replay;
  });
  expect(seen.frames).toBeGreaterThan(10);
  expect(seen.bare).toBe(0);
});
