import type { Page } from '@playwright/test';

import { expect, pixelPng, test } from '../fixtures';
import { addLayer, call, openImage, start } from './agent';

/*
 * The levels an agent reads are the ones the person's histogram counts
 * (docs/build/items/S-11.md): every pixel counted is the picture's own,
 * none mixed with its neighbors, so what is lost is said as it is.
 */

type Numbers = { mean: number; median: number; stdDev: number };
type Histogram = {
  pixels: number;
  luminosity: Numbers;
  red: Numbers;
  green: Numbers;
  blue: Numbers;
  clipped: { shadows: number; highlights: number };
  clear?: number;
};

const sampled = async (page: Page, upTo: string | null = null) =>
  (await call(page, 'sample', {
    photoId: null,
    points: null,
    size: null,
    region: null,
    upTo,
  })) as { histogram: Histogram; size: { width: number; height: number } };

/** Always the same scatter over the picture, 0–1. */
const scatter = (x: number, y: number) =>
  ((Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 0) / 2 ** 32;

test('a busy picture’s lost pixels are said as they are, not blurred away', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await start(page);
  const [W, H] = [3000, 2000];
  const lost = { highlights: 0, shadows: 0 };
  const buffer = pixelPng(W, H, (x, y) => {
    const at = scatter(x, y);
    if (at < 0.3) {
      lost.highlights++;
      return [255, 180, 90];
    }
    if (at > 0.9) {
      lost.shadows++;
      return [20, 0, 40];
    }
    return [120, 130, 140];
  });
  await openImage(page, { name: 'busy.png', mimeType: 'image/png', buffer });
  const { histogram, size } = await sampled(page);
  expect(size).toEqual({ width: W, height: H });
  const percent = (n: number) => (n / W / H) * 100;
  const { clipped } = histogram;
  expect(Math.abs(clipped.highlights - percent(lost.highlights))).toBeLessThan(
    1,
  );
  expect(Math.abs(clipped.shadows - percent(lost.shadows))).toBeLessThan(1);
});

test('what was just edited is counted, and a picture under it by its step', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'flat.png',
    mimeType: 'image/png',
    buffer: pixelPng(2800, 40, () => [100, 100, 100]),
  });
  const own = await addLayer(page, 'layer:levels', { auto: false, white: 200 });
  // Right after the edit: not the picture before it, nor its preview.
  const now = await sampled(page);
  expect(now.histogram.red).toEqual({ mean: 128, median: 128, stdDev: 0 });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
  });
  expect((await sampled(page)).histogram.clipped.highlights).toBe(100);
  const under = await sampled(page, own.stepId as string);
  expect(under.histogram.red.mean).toBe(128);
  const opened = await sampled(page, 'source');
  expect(opened.histogram.red.mean).toBe(100);
});
