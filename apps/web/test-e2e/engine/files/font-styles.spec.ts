import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { addLayer, box, exported, newCanvas, setValues, start } from '../agent';

/*
 * A text's weight, Thin to Black, and italics, as an agent sets them: a
 * Google family loads the weight it has nearest and its own italics, on
 * the canvas and in outlines (an SVG); a font without italics is slanted.
 * The fonts are stood in for (`googleFonts`, `outlineFonts`).
 */

/** Every Google Fonts address asked for, the stand-in still answering. */
async function googleAsks(page: Page) {
  const urls: string[] = [];
  await page
    .context()
    .route('https://fonts.googleapis.com/css2?family=*', (route) => {
      urls.push(decodeURIComponent(route.request().url()));
      return route.fallback();
    });
  return urls;
}

/**
 * How far the light pixels lean right: where they start in the top fifth
 * of their rows less where they start in the bottom fifth, in pixels.
 */
async function inkLean(page: Page) {
  const file = await exported(page, {});
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    context.drawImage(bitmap, 0, 0);
    const {
      data: pixels,
      width,
      height,
    } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const starts: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (pixels[(y * width + x) * 4] > 128) {
          starts.push(x);
          break;
        }
      }
    }
    const fifth = Math.max(1, Math.floor(starts.length / 5));
    const mean = (values: number[]) =>
      values.reduce((sum, value) => sum + value, 0) / values.length;
    return mean(starts.slice(0, fifth)) - mean(starts.slice(-fifth));
  }, file.base64);
}

test('a Google family draws the weight it has and its own italics', async ({
  page,
  outlineFonts,
}) => {
  const asked = await googleAsks(page);
  await start(page);
  await newCanvas(page, 400, 200, '#000000', 'type');
  await addLayer(page, 'layer:text', {
    text: 'Lean',
    font: 'g:Lora',
    weight: 500,
    italic: true,
    color: '#ffffff',
    position: 'free',
    placement: box(0.1, 0.1, 0.8, 0.3),
  });
  await addLayer(page, 'layer:text', {
    text: 'Thin',
    font: 'g:Inter',
    weight: 100,
    color: '#ffffff',
    position: 'free',
    placement: box(0.1, 0.5, 0.8, 0.3),
  });
  // Oswald has 200 to 700: Black draws from its Bold.
  await addLayer(page, 'layer:text', {
    text: 'Heavy',
    font: 'g:Oswald',
    weight: 900,
    color: '#ffffff',
    position: 'top-left',
  });
  await exported(page, {});
  await expect
    .poll(() => asked)
    .toEqual(
      expect.arrayContaining([
        expect.stringContaining('family=Lora:ital,wght@1,500'),
        expect.stringContaining('family=Inter:wght@100'),
        expect.stringContaining('family=Oswald:wght@700'),
      ]),
    );

  // The outlines (an SVG keeps Google text as vectors) are the italic file's.
  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg).not.toContain('<image ');
  expect(outlineFonts).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/@fontsource\/lora@[\d.]+\/500-italic\.css$/),
      expect.stringMatching(/@fontsource\/inter@[\d.]+\/100\.css$/),
    ]),
  );
});

test('italic in a font without italics is slanted', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 200, '#000000', 'type');
  const { stepId } = await addLayer(page, 'layer:text', {
    text: 'IIII',
    font: 'g:Oswald',
    weight: 400,
    size: 30,
    color: '#ffffff',
    position: 'center',
  });
  expect(Math.abs(await inkLean(page))).toBeLessThan(2);
  await setValues(page, stepId as string, { italic: true });
  // About 12°: the tops lean right by a fifth of the letters' height.
  expect(await inkLean(page)).toBeGreaterThan(5);
});
