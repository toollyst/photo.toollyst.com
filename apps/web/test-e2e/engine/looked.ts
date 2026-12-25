import type { Page } from '@playwright/test';

import { expect } from '../fixtures';
import { exported } from './agent';

/** Runs `look` in the page on the photo's file: its RGBA and size. */
export async function looked<T, A>(
  page: Page,
  look: (
    picture: { data: Uint8ClampedArray; width: number; height: number },
    given: A,
  ) => T,
  given: A,
  photoId: string | null = null,
): Promise<T> {
  const file = await exported(page, { photoId });
  expect(file.mimeType).toBe('image/png');
  return page.evaluate(
    async ({ data, look, given }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]), {
        premultiplyAlpha: 'none',
      });
      const { width, height } = bitmap;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      const picture = context.getImageData(0, 0, width, height);
      return new Function(
        'picture',
        'given',
        `return (${look})(picture, given)`,
      )(picture, given);
    },
    { data: file.base64, look: String(look), given: given as unknown },
  ) as Promise<T>;
}

/**
 * How much of a picture's detail is left round places of the photo's file
 * (0–1 across and down): how far its brightness spreads there, 0–255.
 */
export const detailAt = (
  page: Page,
  places: readonly (readonly [x: number, y: number])[],
  reach = 10,
) =>
  looked(
    page,
    ({ data, width, height }, { places, reach }) =>
      places.map(([across, down]) => {
        const [cx, cy] = [
          Math.round(across * (width - 1)),
          Math.round(down * (height - 1)),
        ];
        let [sum, squares, count] = [0, 0, 0];
        for (
          let y = Math.max(0, cy - reach);
          y <= Math.min(height - 1, cy + reach);
          y++
        ) {
          for (
            let x = Math.max(0, cx - reach);
            x <= Math.min(width - 1, cx + reach);
            x++
          ) {
            const value = data[(y * width + x) * 4 + 1];
            sum += value;
            squares += value * value;
            count++;
          }
        }
        return Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2));
      }),
    { places, reach },
  );
