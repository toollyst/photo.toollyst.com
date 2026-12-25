import type { Page } from '@playwright/test';

import { dragOn, openGroup, put } from './column';
import {
  beforeOn,
  bytesOf,
  compareButton,
  drawnNow,
  fields,
  holdBefore,
  lookOn,
  nameIn,
  nowOn,
  saidOf,
  stageOf,
  whileHeld,
} from './compare';
import { fill } from './develop';
import { call, colorsAt, type Point, standInLibRaw } from './engine/agent';
import { H, light, RAW, values16, valuesOf, W } from './engine/develop';
import { startWithEveryModel } from './engine/every-model';
import { drawn, idle } from './engine/kept';
import { expect, openWithPicker, settle, test, ui } from './fixtures';
import { historyOf, openHistory } from './history';

/*
 * What a comparison shows, to the pixel (docs/build/items/S-18.md): at 100 %
 * the photo's own pixels, and of what a model drew what is kept, no model
 * run for it.
 */

const selectPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

test.describe('at 100 %', () => {
  test.describe.configure({ timeout: 120_000 });

  /** A photo larger than its previews, at 100 %, its own pixels there. */
  const large = async (page: Page) => {
    await page.goto('/');
    await openWithPicker(page, [
      await fields(page, { width: 3000, height: 2000 }),
    ]);
    await settle(page);
    // Nothing done to it yet: a picture of the engine's.
    await put(page, 'layer:adjust', { exposure: 0 });
    await selectPhoto(page);
    const group = await openGroup(page, 'Sharpness');
    await group.getByRole('button', { name: 'View at 100%' }).click();
    await expect(stageOf(page)).toHaveAttribute('data-zoom', '1');
    await drawnNow(page);
  };

  test('the photo as it was is its own pixels: as opened, at a snapshot, by a line and beside', async ({
    page,
  }) => {
    await large(page);
    const opened = await bytesOf(nowOn(page));
    await openHistory(page);
    await put(page, 'layer:shape', {
      fill: '#ff0000',
      strokeWidth: 0,
      placement: { x: 0.45, y: 0.45, width: 0.05, height: 0.05, rotation: 0.3 },
    });
    await selectPhoto(page);
    await drawnNow(page);
    const shaped = await bytesOf(nowOn(page));
    await historyOf(page).take.click();
    await page.keyboard.type('Red');
    await page.keyboard.press('Enter');
    await openGroup(page, 'Light');
    await fill(page, 'Exposure', 30);
    await drawnNow(page);

    await holdBefore(page);
    await expect
      .poll(() => bytesOf(lookOn(page).locator('canvas').last()))
      .toBe(opened);
    await page.keyboard.up('Backslash');

    await compareButton(page).click();
    await expect.poll(() => bytesOf(beforeOn(page))).toBe(opened);
    await historyOf(page).chip('Red').hover();
    await historyOf(page)
      .chip('Red')
      .getByRole('button', { name: 'More about Red' })
      .click();
    await page.getByRole('menuitem', { name: 'Compare with this' }).click();
    await expect.poll(() => bytesOf(beforeOn(page))).toBe(shaped);
    await page.keyboard.press('y');
    await expect(beforeOn(page)).toBeVisible();
    // The same place of both, and each its own pixels: a pixel a pixel.
    const [before, now] = await Promise.all([
      beforeOn(page).evaluate((c: HTMLCanvasElement) => [c.width, c.height]),
      nowOn(page).evaluate((c: HTMLCanvasElement) => [c.width, c.height]),
    ]);
    expect(before).toEqual(now);
    await expect(stageOf(page)).toHaveAttribute('data-zoom', '1');
  });

  test('without a value it is too, where its layers can be drawn on a part, and says why where they can’t', async ({
    page,
  }) => {
    await large(page);
    await fill(page, 'Sharpening', 120);
    await openGroup(page, 'Noise');
    await fill(page, 'Luminance', 40);
    await openGroup(page, 'Light');
    await fill(page, 'Contrast', 30);
    await drawnNow(page);
    const now = await bytesOf(nowOn(page));
    const names = [
      ['Sharpness', 'Sharpening', 'Reset sharpening'],
      ['Noise', 'Luminance', 'Reset luminance'],
      ['Light', 'Contrast', 'Reset contrast'],
    ] as const;
    for (const [group, name, reset] of names) {
      const held = await whileHeld(
        page,
        await nameIn(page, group, name),
        async () => {
          await expect(lookOn(page)).toHaveCount(1, { timeout: 20_000 });
          await expect(saidOf(page)).toHaveText(`Without ${name}`);
          return bytesOf(lookOn(page).locator('canvas').last());
        },
      );
      expect(held, name).not.toBe(now);
      await ui(page).column.getByRole('button', { name: reset }).click();
      await drawnNow(page);
      await expect.poll(() => bytesOf(nowOn(page)), name).toBe(held);
      await undo(page);
      await drawnNow(page);
      await expect.poll(() => bytesOf(nowOn(page))).toBe(now);
    }
    // A blur over it reads the whole picture.
    await put(page, 'layer:blur', { radius: 5 });
    await selectPhoto(page);
    await drawnNow(page);
    await whileHeld(page, await nameIn(page, 'Light', 'Contrast'), async () => {
      await expect(lookOn(page)).toHaveCount(1, { timeout: 20_000 });
      await expect(saidOf(page)).toContainText('A little soft');
      await expect(saidOf(page)).toContainText('Gaussian blur');
    });
  });
});

test.describe('of what models drew', () => {
  test.use({ diskProfile: true });
  test.describe.configure({ timeout: 180_000 });

  const ORDER: Point[] = [
    [0.3, 0.3],
    [0.3, 0.8],
    [0.62, 0.55],
    [0.85, 0.3],
  ];
  const colors = async (page: Page, photoId: string) =>
    colorsAt(page, ORDER, photoId);

  test('nothing is asked again: shown of what is kept, or said why not', async ({
    page,
  }) => {
    const every = await startWithEveryModel(page);
    // The photo made larger, and no more: what it was before a model drew it.
    const { photoId: plain } = await drawn(
      page,
      every,
      [900, 600],
      async (_, photoId) => {
        await call(page, 'add_layer', {
          photoId,
          toolId: 'layer:resize',
          values: { mode: 'scale', scale: 200, smoothing: 'high' },
          layerId: null,
        });
      },
    );
    await call(page, 'show', { what: 'home', photoId: null });

    const { photoId, runs } = await drawn(page, every, [900, 600], async () => {
      await put(page, 'layer:upscale', { factor: '2' });
      await put(page, 'layer:denoise', { strength: 100 });
      await idle(page);
      await selectPhoto(page);
      await openGroup(page, 'Light');
      await fill(page, 'Exposure', 40);
    });
    const show = async (photoId: string) => {
      await call(page, 'show', { what: 'photo', photoId });
      // The one before it is there until this one is drawn.
      await expect(page.locator('[data-stage]')).toHaveCount(1);
    };
    await show(plain);
    await selectPhoto(page);
    await drawnNow(page);
    const larger = await bytesOf(nowOn(page));
    await show(photoId);
    await drawnNow(page);
    await holdBefore(page);
    expect(await bytesOf(lookOn(page).locator('canvas').last())).toBe(larger);
    await page.keyboard.up('Backslash');
    await whileHeld(page, await nameIn(page, 'Light', 'Exposure'), async () => {
      await expect(lookOn(page)).toHaveCount(1, { timeout: 20_000 });
    });
    expect(every.runs).toEqual(runs);

    // A cut-out over it would have to look again.
    await put(page, 'layer:cutout');
    await idle(page);
    await selectPhoto(page);
    const cut = { ...every.runs };
    await whileHeld(page, await nameIn(page, 'Light', 'Exposure'), async () => {
      await expect(saidOf(page)).toContainText(
        /Can’t be shown: .* over it would have to be worked out again/,
      );
      await expect(lookOn(page)).toHaveCount(0);
    });
    await holdBefore(page);
    await page.keyboard.up('Backslash');
    expect(every.runs).toEqual(cut);
  });

  test('a RAW developed and enlarged is what the camera saw, made larger and no more', async ({
    page,
  }) => {
    const every = await startWithEveryModel(page);
    await standInLibRaw(page, W, H, values16(light));
    await page.goto('/');
    await openWithPicker(page, [RAW]);
    await idle(page);
    // As the camera saw it, and larger.
    const larger = await put(page, 'layer:resize', {
      mode: 'scale',
      scale: 200,
      smoothing: 'high',
    });
    await selectPhoto(page);
    await drawnNow(page);
    const plain = await bytesOf(nowOn(page));
    await call(page, 'remove', { photoId: null, id: larger.stepId });
    await put(page, 'layer:upscale', { factor: '2' });
    await idle(page);
    await selectPhoto(page);
    await openGroup(page, 'Light');
    await fill(page, 'Exposure', 1);
    await expect
      .poll(async () => (await valuesOf(page, 'layer:raw'))?.exposure)
      .toBe(1);
    await idle(page);
    expect(await bytesOf(nowOn(page))).not.toBe(plain);
    const runs = { ...every.runs };
    await holdBefore(page);
    expect(await bytesOf(lookOn(page).locator('canvas').last())).toBe(plain);
    await page.keyboard.up('Backslash');
    expect(every.runs).toEqual(runs);
  });

  test('painted back over an enlarging it is what the model drew, and what it drew before the noise was taken out', async ({
    page,
  }) => {
    const every = await startWithEveryModel(page);
    const { photoId } = await drawn(page, every, [600, 400], async () => {
      await put(page, 'layer:upscale', { factor: '2' });
      await idle(page);
    });
    const enlarged = await colors(page, photoId);
    await selectPhoto(page);
    await openGroup(page, 'Light');
    await fill(page, 'Exposure', 50);
    await idle(page);
    expect(await colors(page, photoId)).not.toEqual(enlarged);
    const runs = { ...every.runs };
    await openHistory(page);
    const paintFrom = async (line: string) => {
      const entry = historyOf(page).line(line).last();
      await entry.hover();
      await entry.getByRole('button', { name: `More about ${line}` }).click();
      await page.getByRole('menuitem', { name: 'Paint this back' }).click();
      const options = ui(page).column.getByRole('region', {
        name: 'History brush',
      });
      await options.getByRole('slider', { name: 'Soft edge' }).focus();
      await page.keyboard.press('Home');
      await options.getByRole('slider', { name: 'Brush size' }).focus();
      await page.keyboard.press('End');
      // All of the left half, in two strokes.
      await dragOn(page, [0.1, 0.3], [0.45, 0.3]);
      await dragOn(page, [0.1, 0.8], [0.45, 0.8]);
      await expect(
        stageOf(page).locator('canvas[data-painted-back]'),
      ).toHaveCount(0, { timeout: 20_000 });
      await idle(page);
    };
    await paintFrom('As opened');
    const painted = await colors(page, photoId);
    expect(painted.slice(0, 2)).toEqual(enlarged.slice(0, 2));
    expect(painted[3]).not.toEqual(enlarged[3]);
    expect(every.runs).toEqual(runs);
    await expect(page.locator('[data-painted-note]')).toHaveCount(0);

    // Noise taken out since: the edit before it, painted, has the model's own.
    await undo(page);
    await undo(page);
    await undo(page);
    await page.keyboard.press('Escape');
    await put(page, 'layer:denoise', { strength: 100 });
    await idle(page);
    expect(await colors(page, photoId)).not.toEqual(enlarged);
    const denoised = { ...every.runs };
    await selectPhoto(page);
    await paintFrom('Add Upscale');
    expect((await colors(page, photoId)).slice(0, 2)).toEqual(
      enlarged.slice(0, 2),
    );
    expect(every.runs).toEqual(denoised);
  });
});
