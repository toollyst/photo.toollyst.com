import type { Page } from '@playwright/test';

import type { Point } from '../engine/agent';

/*
 * The photo while its crop is in hand, for the tests: pictures of it lie
 * where they go, each on a canvas of its own.
 */

/** What shows on the screen at places of the stage's picture (0–1): the top canvas there, read where it is drawn. */
export const shownOnCrop = (page: Page, places: readonly Point[]) =>
  page.evaluate((places) => {
    const box = document
      .querySelector('[data-crop-stage], [data-stage] canvas')
      ?.getBoundingClientRect();
    if (!box) return [];
    const read = new OffscreenCanvas(5, 5).getContext('2d', {
      willReadFrequently: true,
    });
    if (!read) throw new Error('no canvas');
    return places.map(([x, y]) => {
      const [left, top] = [box.left + box.width * x, box.top + box.height * y];
      const under = [...document.querySelectorAll('[data-stage] canvas')]
        .filter((each) => getComputedStyle(each).visibility === 'visible')
        .toReversed();
      for (const each of under as HTMLCanvasElement[]) {
        const on = each.getBoundingClientRect();
        const [u, v] = [
          (left - on.left) / on.width,
          (top - on.top) / on.height,
        ];
        if (u < 0 || v < 0 || u > 1 || v > 1 || !each.width) continue;
        read.clearRect(0, 0, 5, 5);
        read.drawImage(each, 2 - u * each.width, 2 - v * each.height);
        const { data } = read.getImageData(0, 0, 5, 5);
        const sums = [0, 0, 0, 0];
        data.forEach((value, i) => {
          sums[i % 4] += value;
        });
        if (sums[3] > 0) return sums.slice(0, 3).map((sum) => sum / 25);
      }
      return [-1, -1, -1];
    });
  }, places as Point[]);
