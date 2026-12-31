import type { Page } from '@playwright/test';
import { open, panelOf } from '../color/develop';
import { stepsOf } from '../engine/develop';
import { noiseModel, noisyPhoto, roughPhoto } from '../engine/models/noise';
import { standInDownloads } from '../files/found-downloads';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { closeValues, openGroup, openValues } from '../screens/column';
import {
  aiNoise,
  at100,
  openDetails,
  photoBox,
  pill,
  shownPart,
} from './detail';

/*
 * Sharpness and Noise under a finger (docs/build/items/S-14.md), for the
 * tablet's and the phone's tests: the photo at 100 % beside its values, the
 * edges by their button, and AI noise reduction got, at work and stopped.
 */

const edges = (page: Page) =>
  page.locator('[data-clipping-marks="edges"]:visible');

export function detailByFinger() {
  test('100 % and back by a tap, the photo beside its values; the edges by their button', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roughPhoto(3600, 2400));
    const { stage, column } = ui(page);
    await openGroup(page, 'Sharpness');
    // The sheet has moved the photo to where it stays.
    await expect
      .poll(async () => {
        const before = await photoBox(page);
        await page.waitForTimeout(100);
        return JSON.stringify(before) === JSON.stringify(await photoBox(page));
      })
      .toBe(true);
    const fit = await photoBox(page);
    await expectFingerSized({ 'View at 100%': at100(page) });
    await at100(page).tap();
    await expect(at100(page)).toHaveAttribute('aria-pressed', 'true');
    // A pixel of the photo on one of the screen, of which there are more to a CSS px.
    const ratio = await page.evaluate(() => window.devicePixelRatio);
    expect(ratio).toBeGreaterThan(1);
    await expect
      .poll(async () => (await photoBox(page)).width * ratio)
      .toBeCloseTo(3600, 0);
    await expect(stage).toBeInViewport();
    // What is seen of it is some of the photo, near its middle.
    const part = await shownPart(page);
    expect(part.left).toBeLessThan(0.5);
    expect(part.right).toBeGreaterThan(0.5);
    expect(part.right - part.left).toBeLessThan(0.5);
    await at100(page).tap();
    await expect.poll(() => photoBox(page)).toEqual(fit);

    await openDetails(page, 'Sharpening details');
    const button = column.getByRole('button', { name: 'Show the edges' });
    await button.scrollIntoViewIfNeeded();
    await expectFingerSized({ 'Show the edges': button });
    await button.tap();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(edges(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    // Folded away, the photo is itself again.
    await panelOf(page)
      .getByRole('button', { name: /^Sharpness/ })
      .tap();
    await expect(edges(page)).toHaveCount(0);
  });

  test('AI noise reduction: its model got, at work off the photo with the values open or away, stopped by a tap', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const model = await noiseModel(page, { held: true, kept: false });
    const { come } = await standInDownloads(page, ['denoise']);
    await page.goto('/');
    await open(page, noisyPhoto(1600, 2400));
    await openGroup(page, 'Noise');
    await aiNoise(page).tap();
    const card = panelOf(page).locator('[data-models-card]');
    await card.scrollIntoViewIfNeeded();
    await expect(card).toContainText(/MB/);
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    await card.getByRole('button', { name: 'Download' }).tap();
    await come(1);
    await expect(pill(page)).toBeVisible({ timeout: 20_000 });
    /** It is on the screen, and off a photo shown whole. */
    const clear = async () => {
      await expect(pill(page)).toBeInViewport({ ratio: 1 });
      const [said, photo] = [
        await pill(page).boundingBox(),
        await photoBox(page),
      ];
      if (!said) throw new Error('no pill');
      return said.y + said.height - photo.y;
    };
    await expect.poll(clear).toBeLessThanOrEqual(0);
    await closeValues(page);
    await expect.poll(clear).toBeLessThanOrEqual(0);
    model.let(1);
    await expect(pill(page)).toContainText('1 of 20');
    const stop = pill(page).getByRole('button', { name: 'Stop' });
    await stop.tap();
    await expect(pill(page)).toHaveCount(0, { timeout: 500 });
    await openValues(page);
    await expect(aiNoise(page)).not.toBeChecked();
    expect(await stepsOf(page)).toMatchObject([
      { toolId: 'layer:denoise', hidden: true },
    ]);
    model.let();
  });
}
