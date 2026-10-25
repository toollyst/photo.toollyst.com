import { describe, expect, it } from 'vitest';

import { dabBins } from '../../src/brush/dab-bins';
import { type Dab, strokeDabs } from '../../src/brush/dabs';
import { dabReach, dabsBox } from '../../src/brush/paint';
import type { Stroke } from '../../src/core/types';

/*
 * A stroke's dabs sorted into the tiles of its box, as a GPU pass stamps
 * them: each pixel meets exactly the dabs `paintedStroke` lays on it, in
 * the same order.
 */

const W = 90;
const H = 70;

/** The dabs `paintedStroke` lays on the pixel (x, y), in order. */
function laidOn(dabs: Dab[], x: number, y: number, sampled: boolean) {
  const box = dabsBox(dabs, W, H, sampled);
  if (!box) return [];
  return dabs.flatMap((dab, index) => {
    if (dab.alpha <= 0) return [];
    const r = dabReach(dab, sampled);
    const fromX = Math.max(box.x, Math.floor(dab.x - r));
    const toX = Math.min(box.x + box.width, Math.ceil(dab.x + r));
    const fromY = Math.max(box.y, Math.floor(dab.y - r));
    const toY = Math.min(box.y + box.height, Math.ceil(dab.y + r));
    return x >= fromX && x < toX && y >= fromY && y < toY ? [index] : [];
  });
}

const stroke: Stroke = {
  erase: false,
  size: 14,
  points: [0.05, 0.1, 0.5, 0.9, 0.97, 0.2],
  color: '#ff0000',
  brush: { spacing: 30, scatter: 40, sizeJitter: 50, roundness: 40 },
};

describe('dab bins', () => {
  for (const sampled of [false, true]) {
    it(`give each pixel the dabs laid on it, in order${sampled ? ' (a sampled tip)' : ''}`, () => {
      const dabs = strokeDabs(stroke, W, H, 3);
      // Some paint none: they are left out.
      dabs[2] = { ...dabs[2], alpha: 0 };
      const box = dabsBox(dabs, W, H, sampled);
      if (!box) throw new Error('No box.');
      const tile = 8;
      const bins = dabBins(dabs, box, tile, sampled);
      expect(bins.columns).toBe(Math.ceil(box.width / tile));
      expect(bins.rows).toBe(Math.ceil(box.height / tile));
      expect(bins.starts.length).toBe(bins.columns * bins.rows + 1);
      for (let y = box.y; y < box.y + box.height; y++) {
        for (let x = box.x; x < box.x + box.width; x++) {
          const t =
            Math.floor((y - box.y) / tile) * bins.columns +
            Math.floor((x - box.x) / tile);
          const binned = Array.from(
            bins.list.subarray(bins.starts[t], bins.starts[t + 1]),
          );
          const want = laidOn(dabs, x, y, sampled);
          // A tile's list holds every dab on its pixels, in order.
          expect(want.every((index) => binned.includes(index))).toBe(true);
          expect([...binned].sort((a, b) => a - b)).toEqual(binned);
        }
      }
      expect(Array.from(bins.list)).not.toContain(2);
    });
  }

  it('holds nothing for no dabs', () => {
    const bins = dabBins([], { x: 0, y: 0, width: 10, height: 10 }, 16, false);
    expect(Array.from(bins.starts)).toEqual([0, 0]);
    expect(bins.list.length).toBe(0);
  });
});
