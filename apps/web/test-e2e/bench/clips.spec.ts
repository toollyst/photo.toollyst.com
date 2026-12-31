import { film } from '../canvas/films';
import { clips, openMotion, panel } from '../canvas/motion';
import { addLayer, exported, newCanvas, start } from '../engine/agent';
import { expect, stubMedia, test } from '../fixtures';

/*
 * How soon a video with words over it plays, what it misses, how long it
 * takes to be saved, and how much a long sound takes
 * (docs/build/items/N-12.md). Run by hand: `BENCH=1 … --project=bench`.
 */

declare const __photoE2E: {
  player: () => { time: number; isPlaying: boolean; missed: number };
};

test('thirty seconds of 1080p with words over them', async ({ page }) => {
  test.setTimeout(600_000);
  await stubMedia(page);
  await start(page);
  await newCanvas(page, 1920, 1080, '#000000', 'Film');
  await openMotion(page);
  const data = await film(page, {
    seconds: 30,
    width: 1920,
    height: 1080,
  });
  const chooser = page.waitForEvent('filechooser');
  await panel(page).getByRole('button', { name: 'Video or sound' }).click();
  const put = Date.now();
  await (await chooser).setFiles({
    name: 'film.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from(data, 'base64'),
  });
  await expect(clips(page)).toHaveCount(2);
  console.log(`on the timeline in ${Date.now() - put} ms`);
  await addLayer(page, 'layer:shape', {
    fill: '#e4572e',
    placement: { x: 0.1, y: 0.7, width: 0.3, height: 0.2, rotation: 0 },
  });
  await page.waitForTimeout(3000);
  for (const round of [1, 2]) {
    const began = await page.evaluate(async () => {
      const button = document.querySelector<HTMLElement>(
        '[data-motion-panel] button[aria-label="Play"]',
      );
      const at = __photoE2E.player().time;
      const from = performance.now();
      button?.click();
      while (__photoE2E.player().time === at) {
        await new Promise(requestAnimationFrame);
      }
      return performance.now() - from;
    });
    await page.waitForTimeout(12_000);
    const { missed, time } = await page.evaluate(() => __photoE2E.player());
    await panel(page).getByRole('button', { name: 'Pause' }).click();
    console.log(
      `${round}: starts in ${began.toFixed(0)} ms, at ${time.toFixed(1)} s missed ${missed} of 360`,
    );
  }
  const at = Date.now();
  await exported(page, { format: 'mp4' });
  console.log(`saved in ${((Date.now() - at) / 1000).toFixed(1)} s`);
});
