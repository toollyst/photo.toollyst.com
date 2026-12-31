import { writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { callTool, expect, openWithPicker, test } from '../fixtures';
import { largeScene, openAdd, SEEN, steps } from '../screens/add-sheet';
import { followed, idle } from './followed';

/*
 * The filters on a 24 MP photo (docs/build/items/S-17.md): what each one
 * the Filters tab adds changes once the photo is as large as a screen, and
 * how a point follows the hand while the picture is worked out. Not a
 * test: it takes long and hangs on the machine, so it is run by hand, a
 * heading at a time.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/filters --project=bench -g Artistic
 */

/** Those that needn't show, and why (S-17's list). */
const MAY_NOT_SHOW: Record<string, string> = {
  Glass: 'E-13',
  'Ocean ripple': 'E-13',
  Wind: 'E-13',
  Diffuse: 'E-13',
  Facet: 'E-13',
  Fragment: 'E-13',
  Mezzotint: 'E-13',
  'Find edges': 'E-13',
  // At its largest size and full strength already: 2.65.
  'Sprayed strokes': 'E-13',
  'De-interlace': 'mends a video still’s torn lines alone',
  'NTSC colors': 'changes colors too strong for TV alone',
  'Custom filter': 'its kernel is written by hand',
};

/** The photo as it is, 1000 px long, as a PNG. */
async function rendered(page: Page) {
  const { content } = await callTool(
    page,
    'render_photo',
    { photoId: null, maxSide: 1000 },
    'ask',
  );
  const picture = content.find((part) => part.type === 'image');
  if (picture?.type !== 'image') throw new Error('no picture');
  return `data:${picture.mimeType};base64,${picture.data}`;
}

/** The mean difference of two pictures, of 255. */
const apart = (page: Page, one: string, other: string) =>
  page.evaluate(
    async (urls) => {
      const [a, b] = await Promise.all(
        urls.map(async (url) => {
          const image = await createImageBitmap(
            await (await fetch(url)).blob(),
          );
          const canvas = new OffscreenCanvas(image.width, image.height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no canvas');
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      let sum = 0;
      for (let i = 0; i < a.length; i++) {
        if (i % 4 !== 3) sum += Math.abs(a[i] - b[i]);
      }
      return sum / (a.length * 0.75);
    },
    [one, other],
  );

for (const heading of [
  'Color looks',
  'Artistic',
  'Brush strokes',
  'Sketch',
  'Texture',
  'Distort',
  'Stylize',
  'Pixelate',
  'Light & clouds',
  'Other',
]) {
  test(`what each filter of ${heading} changes on 24 MP`, async ({
    page,
  }, info) => {
    test.setTimeout(0);
    await page.goto('/');
    await openWithPicker(page, [await largeScene(page)]);
    await idle(page);
    const before = await rendered(page);
    let sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Filters' }).click();
    const names = await sheet
      .getByRole('region', { name: heading, exact: true })
      .getByRole('button')
      .allInnerTexts();
    await page.keyboard.press('Escape');
    for (const name of names) {
      sheet = await openAdd(page);
      await sheet.getByRole('tab', { name: 'Filters' }).click();
      const start = Date.now();
      await sheet.getByRole('button', { name, exact: true }).click();
      await idle(page, 600_000);
      const time = Date.now() - start;
      const after = await rendered(page);
      const by = await apart(page, before, after);
      const [{ values }] = await steps(page);
      console.log(
        `24MP ${name}: ${by.toFixed(1)} in ${time} ms`,
        JSON.stringify(values),
      );
      // Kept in test-results, to look at side by side.
      await writeFile(
        info.outputPath(`${name}.png`),
        Buffer.from(after.split(',')[1], 'base64'),
      );
      if (!MAY_NOT_SHOW[name]) {
        expect.soft(by, name).toBeGreaterThanOrEqual(SEEN);
      }
      await page.keyboard.press('ControlOrMeta+z');
      await expect.poll(async () => (await steps(page)).length).toBe(0);
      await idle(page);
    }
  });
}

for (const name of ['Zoom lens flare', 'Spotlight', 'Pinch']) {
  test(`a point of ${name} follows the hand on 24 MP`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await openWithPicker(page, [await largeScene(page)]);
    await idle(page);
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Filters' }).click();
    await sheet.getByRole('button', { name, exact: true }).click();
    await idle(page);
    await followed(
      page,
      name,
      page.locator('[data-point]').first(),
      (share, { width, height }) => [
        Math.sin((share * 90) / 8) * width * 0.12,
        share * height * 0.15,
      ],
    );
  });
}
