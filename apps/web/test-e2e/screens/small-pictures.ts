import type { Page } from '@playwright/test';

import { expect } from '../fixtures';

/* Pictures compared as they look, made small: what a screen shows and the file of it. */

/** A picture made this small, its bytes row by row: a file's, or what a canvas of the page shows. */
export const smallOf = (
  page: Page,
  of: Buffer | string,
  width = 48,
  height = 48,
) =>
  page.evaluate(
    async ({ of, isFile, width, height }) => {
      const source = isFile
        ? await createImageBitmap(
            new Blob([Uint8Array.from(atob(of), (c) => c.charCodeAt(0))]),
          )
        : (document.querySelector(of) as HTMLCanvasElement);
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, width, height);
      return [...context.getImageData(0, 0, width, height).data];
    },
    {
      of: typeof of === 'string' ? of : of.toString('base64'),
      isFile: typeof of !== 'string',
      width,
      height,
    },
  );

/** How far two small pictures are apart: on the whole, and the share of values far off. */
export function apart(a: number[], b: number[]) {
  let sum = 0;
  let far = 0;
  for (const [i, value] of a.entries()) {
    const off = Math.abs(value - b[i]);
    sum += off;
    if (off > 40) far++;
  }
  return { mean: sum / a.length, far: far / a.length };
}

/** What was shown is what the file is. */
export async function isAsShown(page: Page, shown: number[], file: Buffer) {
  const { mean, far } = apart(shown, await smallOf(page, file));
  expect(mean).toBeLessThan(3);
  expect(far).toBeLessThan(0.01);
}
