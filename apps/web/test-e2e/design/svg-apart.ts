import type { Page } from '@playwright/test';

import { exported } from '../engine/agent';
import { SIZE } from './pen';

/** How many pixels of the exported photo and of its SVG differ to the eye, and how many are a red line's. */
export async function apart(page: Page) {
  const files = [
    await exported(page),
    await exported(page, { format: 'svg' }),
  ].map(({ mimeType, base64 }) => `data:${mimeType};base64,${base64}`);
  return page.evaluate(
    async ([urls, width, height]) => {
      const [a, b] = await Promise.all(
        urls.map(async (url) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          const canvas = new OffscreenCanvas(width, height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no canvas');
          context.drawImage(image, 0, 0, width, height);
          return context.getImageData(0, 0, width, height).data;
        }),
      );
      let differ = 0;
      let line = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i] > 150 && a[i + 1] < 80) line++;
        const far = [0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 64);
        if (far) differ++;
      }
      return { differ, line };
    },
    [files, ...SIZE] as const,
  );
}
