import { describe, expect, it } from 'vitest';

import { guidedFilter } from '../../src/retouch/guided-filter';

const W = 64;
const H = 32;

/** A plane from `value(x, y)`. */
const plane = (value: (x: number, y: number) => number) => {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) out[y * W + x] = value(x, y);
  }
  return out;
};

/** How far the values in columns `from`…`to` spread round their mean. */
const spread = (p: Float32Array, from: number, to: number) => {
  const values: number[] = [];
  for (let y = 4; y < H - 4; y++) {
    for (let x = from; x <= to; x++) values.push(p[y * W + x]);
  }
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(
    values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length,
  );
};

describe('guidedFilter', () => {
  // Gray 100 with a small ripple on the left half, 200 on the right: a
  // ripple far under the spread is smoothed away, the edge between stays.
  const ripple = (x: number, y: number) => ((x * 7 + y * 13) % 5) - 2;
  const input = plane((x, y) => (x < W / 2 ? 100 + ripple(x, y) : 200));

  it('smooths what varies less than the spread, and keeps an edge sharp', () => {
    const [out] = guidedFilter(input, [input], W, H, 4, 10 * 10);
    expect(spread(input, 4, 26)).toBeGreaterThan(1);
    expect(spread(out, 4, 26)).toBeLessThan(0.3);
    // The edge: still a jump of nearly 100 between two neighbours.
    const y = H / 2;
    expect(out[y * W + W / 2] - out[y * W + W / 2 - 1]).toBeGreaterThan(80);
    expect(out[y * W + 2]).toBeCloseTo(100, 0);
    expect(out[y * W + W - 3]).toBeCloseTo(200, 0);
  });

  it('is the same to the bit by itself as by one like it', () => {
    const rough = plane((x, y) => ((x * 7919 + y * 104729) % 251) / 251);
    for (const eps of [0.0004, 0.01]) {
      const [itself] = guidedFilter(rough, [rough], W, H, 5, eps);
      const [other] = guidedFilter(rough, [rough.slice()], W, H, 5, eps);
      expect(itself).toEqual(other);
    }
  });

  it('smooths color the gray guide does not show', () => {
    const guide = plane(() => 120);
    const red = plane((x) => (x % 8 < 4 ? 150 : 130));
    const [out] = guidedFilter(guide, [red], W, H, 4, 10 * 10);
    expect(spread(out, 8, 56)).toBeLessThan(1);
    expect(out[(H / 2) * W + W / 2]).toBeCloseTo(140, 0);
  });
});
