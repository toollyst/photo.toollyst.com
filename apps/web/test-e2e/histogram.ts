import type { Locator, Page } from '@playwright/test';

import { call } from './engine/agent';
import { expect, type TestFile, ui } from './fixtures';

/*
 * The histogram over the photo's values, what is lost, levels and curves
 * (docs/build/items/S-11.md) for their tests in any window: what the window
 * asked the render worker to count and what it was given, and the parts on
 * the screen.
 */

type Bins = number[];
export type Count = {
  photoId: string;
  key: string;
  chain: string;
  preview: boolean;
  side?: number;
  marks?: unknown;
  levels?: {
    luma: Bins;
    red: Bins;
    green: Bins;
    blue: Bins;
    shown: number;
    read: number;
    shadows: number;
    highlights: number;
  };
};
type Watched = { asked: number; most: number; got: Count[] };

/** Hears every count the window asks its render worker for. Before the page opens. */
export async function watchCounts(page: Page) {
  await page.addInitScript(() => {
    type Ask = { key: string; side?: number; marks?: { view: unknown } };
    const counts = { asked: 0, most: 0, got: [] as unknown[] };
    (window as unknown as { __counts: typeof counts }).__counts = counts;
    const waiting = new Map<number, { photoId: string; ask: Ask }>();
    window.Worker = class extends Worker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        // Before the app listens, so an answer is in before the next ask.
        this.addEventListener('message', ({ data }) => {
          const of = data?.type === 'reply' && waiting.get(data.id);
          if (!of) return;
          waiting.delete(data.id);
          if (!data.value) return;
          const { levels, marks: _, ...report } = data.value;
          const plain = levels && {
            ...levels,
            ...Object.fromEntries(
              ['luma', 'red', 'green', 'blue'].map((name) => [
                name,
                [...levels[name]],
              ]),
            ),
          };
          counts.got.push({
            ...report,
            photoId: of.photoId,
            key: of.ask.key,
            side: of.ask.side,
            marks: of.ask.marks?.view,
            levels: plain,
          });
        });
      }
      postMessage(message: unknown, transfer?: unknown) {
        const { type, id, photoId, ask } = (message ?? {}) as {
          type?: string;
          id: number;
          photoId: string;
          ask: Ask;
        };
        if (type === 'count') {
          waiting.set(id, { photoId, ask });
          counts.asked++;
          counts.most = Math.max(counts.most, waiting.size);
        }
        super.postMessage(message, transfer as Transferable[]);
      }
    };
  });
}

export const counts = (page: Page): Promise<Watched> =>
  page.evaluate(
    () =>
      structuredClone(
        (window as unknown as { __counts: unknown }).__counts,
      ) as Watched,
  );

/** The numbers an agent reads of a photo's levels (`sample`), worked out here from the counts. */
export function numbersOf({ levels }: Count) {
  if (!levels) throw new Error('no levels');
  const { shown, read, shadows, highlights } = levels;
  if (!shown) return { pixels: 0 };
  const one = (n: number) => Math.round(n * 10) / 10;
  const of = (bins: Bins) => {
    const mean = bins.reduce((sum, n, v) => sum + n * v, 0) / shown;
    const square = bins.reduce((sum, n, v) => sum + n * v * v, 0) / shown;
    let seen = 0;
    const median = bins.findIndex((n) => {
      seen += n;
      return seen * 2 >= shown;
    });
    return {
      mean: one(mean),
      median,
      stdDev: one(Math.sqrt(Math.max(0, square - mean * mean))),
    };
  };
  return {
    pixels: shown,
    luminosity: of(levels.luma),
    red: of(levels.red),
    green: of(levels.green),
    blue: of(levels.blue),
    clipped: {
      shadows: one((shadows / shown) * 100),
      highlights: one((highlights / shown) * 100),
    },
    ...(shown < read ? { clear: one(((read - shown) / read) * 100) } : {}),
  };
}

/** The levels an agent reads, up to a step (`source`: as opened); not how its mean color lies to skin, which no levels say. */
export async function sampled(page: Page, upTo: string | null = null) {
  const { histogram } = (await call(page, 'sample', {
    photoId: null,
    points: null,
    size: null,
    region: null,
    upTo,
  })) as { histogram: Record<string, unknown> };
  const { bins: _bins, skin: _skin, ...numbers } = histogram;
  return numbers;
}

export const histogramOf = (page: Page) =>
  ui(page).column.locator('[data-photo-histogram]');
export const zonesOf = (page: Page) =>
  histogramOf(page).locator('[data-histogram-zones]');
export const cornerOf = (page: Page, end: 'shadows' | 'highlights') =>
  histogramOf(page).locator(`[data-clipping="${end}"]`);
export const marksOf = (page: Page) =>
  page.locator('[data-clipping-marks]:visible');

/** The drawn shapes' outline, to tell one histogram from another; '' while it is empty. */
export const shapeOf = (within: Locator) =>
  within
    .locator('[data-histogram] path')
    .evaluateAll((paths) =>
      paths.map((path) => path.getAttribute('d')).join('|'),
    );

/** Resting: nothing is calculated or counted, for a while. */
export async function rests(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  let before = -1;
  await expect
    .poll(
      async () => {
        const { asked } = await counts(page);
        const same = asked === before;
        before = asked;
        return same;
      },
      { intervals: [150] },
    )
    .toBe(true);
}

/** The levels last given for the picture the histogram shows, once it rests. */
export async function lastLevels(page: Page): Promise<Count> {
  await rests(page);
  const { got } = await counts(page);
  const last = got.filter(({ levels, marks }) => levels && !marks).at(-1);
  if (!last) throw new Error('nothing was counted');
  return last;
}

/** A picture drawn on a canvas in the page, as a file. */
export async function pictureFile(
  page: Page,
  name: string,
  type: 'image/png' | 'image/jpeg',
  size: { width: number; height: number },
  /** Fills straight RGBA bytes: runs in the page, `x` and `y` in pixels. */
  color: (x: number, y: number) => number[],
): Promise<TestFile> {
  const base64 = await page.evaluate(
    async ({ type, size, color }) => {
      const at = new Function(`return (${color})`)() as (
        x: number,
        y: number,
      ) => number[];
      const { width, height } = size;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const image = new ImageData(width, height);
      for (let i = 0; i < width * height; i++) {
        const [r, g, b, a = 255] = at(i % width, Math.floor(i / width));
        image.data.set([r, g, b, a], i * 4);
      }
      context.putImageData(image, 0, 0);
      const blob = await canvas.convertToBlob({ type, quality: 0.95 });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return btoa(text);
    },
    { type, size, color: color.toString() },
  );
  return { name, mimeType: type, buffer: Buffer.from(base64, 'base64') };
}

/** The color shown on the screen at places of the photo (0–1), from one picture of it. */
export async function shownAt(
  page: Page,
  places: readonly (readonly [number, number])[],
): Promise<number[][]> {
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  const png = (await page.screenshot()).toString('base64');
  return page.evaluate(
    async ({ png, box, places }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const picture = await createImageBitmap(new Blob([bytes]));
      const scale = picture.width / innerWidth;
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      return places.map(([x, y]) => [
        ...context
          .getImageData(
            Math.round((box.x + box.width * x) * scale),
            Math.round((box.y + box.height * y) * scale),
            1,
            1,
          )
          .data.slice(0, 3),
      ]);
    },
    { png, box, places },
  );
}
