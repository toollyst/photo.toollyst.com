import type { Page } from '@playwright/test';

import { expect } from '../../fixtures';
import { exported } from '../agent';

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

export type Kept = {
  kept?: Record<
    string,
    { data: Uint8ClampedArray; width: number; height: number }
  >;
};

/** The photo's pixels, kept in the page under `name` to compare others with. */
export const keep = (page: Page, name: string, photoId: string | null = null) =>
  looked(
    page,
    ({ data, width, height }, name) => {
      const page = globalThis as Kept;
      page.kept = { ...page.kept, [name]: { data, width, height } };
    },
    name,
    photoId,
  );

/**
 * The most the photo differs from what was kept as `name` in a channel, for
 * the pixels `edge` in from its sides: `x`, `y` of it is `at` of that one.
 */
export const apart = (
  page: Page,
  name: string,
  at: { a: number; b: number; c: number; d: number; e: number; f: number },
  edge: number,
) =>
  looked(
    page,
    ({ data, width, height }, { name, at, edge }) => {
      const was = (globalThis as Kept).kept?.[name];
      if (!was) throw new Error('nothing kept');
      let most = 0;
      let seen = 0;
      for (let y = edge; y < height - edge; y++) {
        for (let x = edge; x < width - edge; x++) {
          const u = at.a * x + at.c * y + at.e;
          const v = at.b * x + at.d * y + at.f;
          seen++;
          for (let c = 0; c < 4; c++) {
            const off = Math.abs(
              data[(y * width + x) * 4 + c] -
                was.data[(v * was.width + u) * 4 + c],
            );
            if (off > most) most = off;
          }
        }
      }
      return { most, seen };
    },
    { name, at, edge },
  );
/** Its own places. */
export const ASIS = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
