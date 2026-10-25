import { describe, expect, it } from 'vitest';

import { apply, type Warp, warpRows } from '../../src/stack/align';
import {
  enlargedRows,
  halvedRows,
  ROW_FLOATS,
  warpRead,
  warpTable,
} from '../../src/stack/band-rows';
import { expandedFrom, halfOf } from '../../src/stack/pyramid';

/*
 * What the GPU merge is told row by row (`stack/band-rows.ts`): a warp's
 * coverage is `warpRows`'s, pixel for pixel; the place it reads is the
 * doubles' within a millionth of a pixel when worked out as the GPU's
 * floats do; and the rows a band reads hold every row any pixel of it
 * reads, with the GPU's rounding either way.
 */

const W = 37;
const H = 23;

/** Warps that cover all, part, none; on whole pixels (the edges exactly), turned, scaled, flipped, flat. */
const WARPS: Warp[] = [
  [1, 0, 0, 1, 0, 0],
  [1, 0, 0, 1, 3, 2],
  [1, 0, 0, 1, -3, -2],
  [1, 0, 0, 1, W - 1, 0],
  [1, 0, 0, 1, 0.5, -0.25],
  [Math.cos(0.2), Math.sin(0.2), -Math.sin(0.2), Math.cos(0.2), 4, -3],
  [Math.cos(2.5), Math.sin(2.5), -Math.sin(2.5), Math.cos(2.5), 30, 20],
  [0.5, 0, 0, 0.5, 9, 6],
  [2, 0.1, -0.05, 1.9, -20, -11],
  [-1, 0, 0, 1, W - 1, 0],
  [1, 0, 0, -1, 0, H - 1],
  [0, 0.7, 0.4, 0, 3, 1],
  [1.0001, 0.0002, -0.0003, 0.9998, 0.37, -0.81],
  [1, 0, 0, 1, 100, 0],
];

/** A float32's sum and product, as the GPU rounds them. */
const f = Math.fround;

/** Pixel `x` of row `y`'s place as the GPU works it out from the table. */
function gpuPlace(table: Float32Array, y: number, x: number): [number, number] {
  const o = y * ROW_FLOATS;
  const u = f(table[o + 4] + f(table[o + 6] * x));
  const v = f(table[o + 5] + f(table[o + 7] * x));
  return [
    table[o + 2] + x + Math.floor(u) + (u - Math.floor(u)),
    table[o + 3] + Math.floor(v) + (v - Math.floor(v)),
  ];
}

describe('warpTable', () => {
  it('covers what warpRows covers, pixel for pixel', () => {
    for (const warp of WARPS) {
      const table = warpTable(warp, W, H);
      const covered = new Uint8Array(W * H);
      warpRows(
        new Float32Array(W * H),
        0,
        H - 1,
        W,
        H,
        1,
        warp,
        0,
        H,
        new Float32Array(W * H),
        covered,
      );
      for (let y = 0; y < H; y++) {
        const from = table[y * ROW_FLOATS];
        const to = table[y * ROW_FLOATS + 1];
        for (let x = 0; x < W; x++) {
          expect(x >= from && x < to ? 1 : 0, `${warp} ${x},${y}`).toBe(
            covered[y * W + x],
          );
        }
      }
    }
  });

  it('places each pixel as the doubles do, in floats', () => {
    for (const warp of WARPS) {
      const table = warpTable(warp, W, H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const [mx, my] = apply(warp, x, y);
          const [gx, gy] = gpuPlace(table, y, x);
          expect(Math.abs(gx - mx), `${warp} ${x},${y}`).toBeLessThan(1e-5);
          expect(Math.abs(gy - my), `${warp} ${x},${y}`).toBeLessThan(1e-5);
        }
      }
    }
  });

  it('as it is: covered everywhere, each pixel in its place', () => {
    const table = warpTable(null, W, H);
    for (let y = 0; y < H; y++) {
      expect([table[y * ROW_FLOATS], table[y * ROW_FLOATS + 1]]).toEqual([
        0,
        W,
      ]);
      for (let x = 0; x < W; x++) {
        expect(gpuPlace(table, y, x)).toEqual([x, y]);
      }
    }
  });

  it('writes several pictures into one table', () => {
    const out = new Float32Array(2 * H * ROW_FLOATS);
    warpTable(null, W, H, out, 0);
    warpTable(WARPS[5], W, H, out, H * ROW_FLOATS);
    expect(out.subarray(H * ROW_FLOATS)).toEqual(warpTable(WARPS[5], W, H));
    expect(out.subarray(0, H * ROW_FLOATS)).toEqual(warpTable(null, W, H));
  });
});

describe('the rows a band reads', () => {
  it('warped: every row round a covered pixel, rounded either way', () => {
    for (const warp of [...WARPS, null]) {
      const table = warpTable(warp, W, H);
      for (const rows of [1, 2, 5, H]) {
        for (let from = 0; from < H; from += rows) {
          const to = Math.min(H, from + rows);
          const [top, bottom] = warpRead(table, 0, H, from, to);
          for (let y = from; y < to; y++) {
            const o = y * ROW_FLOATS;
            for (let x = table[o]; x < table[o + 1]; x++) {
              const [, gy] = gpuPlace(table, y, x);
              for (const nudge of [-1e-3, 0, 1e-3]) {
                const y0 = Math.min(H - 1, Math.max(0, Math.floor(gy + nudge)));
                const y1 = Math.min(H - 1, y0 + 1);
                expect(y0, `${warp} ${x},${y}`).toBeGreaterThanOrEqual(top);
                expect(y1, `${warp} ${x},${y}`).toBeLessThanOrEqual(bottom);
              }
            }
          }
        }
      }
    }
  });

  it('halved: the rows reduceRows reads', () => {
    for (const height of [1, 2, 3, 9, 24]) {
      const half = halfOf(height);
      for (let from = 0; from < half; from++) {
        for (let to = from + 1; to <= half; to++) {
          const [top, bottom] = halvedRows(height, from, to);
          for (let y2 = from; y2 < to; y2++) {
            for (let k = -2; k <= 2; k++) {
              const y = Math.min(height - 1, Math.max(0, y2 * 2 + k));
              expect(y).toBeGreaterThanOrEqual(top);
              expect(y).toBeLessThanOrEqual(bottom);
            }
          }
        }
      }
    }
  });

  it('enlarged: the rows expandRows reads, and the exact places', () => {
    for (const tall of [1, 2, 3, 7, 24, 25, 4000, 4001]) {
      const height = halfOf(tall);
      for (const rows of [1, 3, 64]) {
        for (let from = 0; from < tall; from += rows) {
          const to = Math.min(tall, from + rows);
          const [top, bottom] = enlargedRows(height, tall, from, to);
          const [a, b] = expandedFrom(height, tall, from, to);
          expect(top).toBeLessThanOrEqual(a);
          expect(bottom).toBeGreaterThanOrEqual(b);
          for (let y = from; y < to; y++) {
            // The GPU's place, in whole numbers: ((2y + 1)h − H) / 2H.
            const num = (2 * y + 1) * height - tall;
            const y0 =
              num <= 0 ? 0 : Math.min(height - 1, Math.floor(num / (2 * tall)));
            expect(y0).toBeGreaterThanOrEqual(top);
            expect(Math.min(height - 1, y0 + 1)).toBeLessThanOrEqual(bottom);
          }
        }
      }
    }
  });
});
