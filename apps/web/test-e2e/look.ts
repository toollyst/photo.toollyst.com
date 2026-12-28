import { expect, type Page } from '@playwright/test';

/*
 * Home's photos looked at large (docs/build/items/S-41.md): what is on the
 * screen, read from it.
 */

export const lookOf = (page: Page) => {
  const root = page.getByRole('dialog', { name: 'Looking at photos' });
  return {
    root,
    places: root.locator('[data-look]'),
    place: (n: number) => root.locator('[data-look] canvas').nth(n),
    strip: (id: string) => root.locator(`[data-strip="${id}"]`),
    count: root.getByText(/^\d+ \/ \d+$/).last(),
    said: root.getByRole('status').last(),
  };
};

/** The names of the photos shown, left to right. */
export const shownNames = (page: Page) =>
  lookOf(page)
    .root.locator('[data-look] canvas')
    .evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')));

/** Waits until every place shows a picture read this closely. */
export async function reads(page: Page, from: 'thumb' | 'fit' | 'own') {
  await expect
    .poll(() =>
      lookOf(page)
        .root.locator('[data-look]')
        .evaluateAll((all) =>
          all.map((each) => {
            const canvas = each.querySelector('canvas');
            // What is drawn is of the photo there, not of the one before.
            return canvas?.dataset.drawn === each.getAttribute('data-look')
              ? canvas?.dataset.from
              : 'before';
          }),
        )
        .then((all) => [...new Set(all)]),
    )
    .toEqual([from]);
}

/** Pixels of a place's canvas round a point of it, `side` each way, RGB. */
export const pixelsAt = (
  page: Page,
  n: number,
  at: { x: number; y: number },
  side: number,
) =>
  lookOf(page)
    .place(n)
    .evaluate(
      (canvas, { x, y, side }) => {
        const context = (canvas as HTMLCanvasElement).getContext('2d');
        if (!context) throw new Error('no canvas');
        const { data } = context.getImageData(x, y, side, side);
        return Array.from({ length: side }, (_, row) =>
          Array.from({ length: side }, (_, i) => [
            ...data.subarray((row * side + i) * 4, (row * side + i) * 4 + 3),
          ]),
        );
      },
      { ...at, side },
    );

/** Where the one white pixel of a drawn photo (`importDrawn`) is on a place's canvas, and how many there are. */
export const dotOf = (page: Page, n = 0) =>
  lookOf(page)
    .place(n)
    .evaluate((canvas) => {
      const { width, height } = canvas as HTMLCanvasElement;
      const context = (canvas as HTMLCanvasElement).getContext('2d');
      if (!context) throw new Error('no canvas');
      const { data } = context.getImageData(0, 0, width, height);
      const at: [number, number][] = [];
      const dark = (i: number) => data[i] < 60 && data[i + 1] < 60;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = (y * width + x) * 4;
          // Bright, and black on both sides: the edge's line isn't.
          if (data[i] > 190 && dark(i - 4) && dark(i + 4)) at.push([x, y]);
        }
      }
      return { width, height, at };
    });
