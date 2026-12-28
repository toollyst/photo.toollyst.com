import { describe, expect, it } from 'vitest';

import {
  photoRows,
  rowOf,
  rowsBetween,
  stepTo,
} from '../src/shared/lib/photo-rows';

const box = { width: 1200, height: 200, gap: 8 };
const mixed = Array.from(
  { length: 5000 },
  (_, i) => [1.5, 0.667, 1.333, 1, 1.778][i % 5],
);

describe('photoRows', () => {
  it('fills every row but the last, at about the height asked for', () => {
    const rows = photoRows(mixed, box);
    const count = rows.heights.length;
    expect(rows.starts.at(-1)).toBe(mixed.length);
    for (let row = 0; row < count - 1; row++) {
      const last = rows.starts[row + 1] - 1;
      expect(rows.lefts[last] + rows.widths[last]).toBeCloseTo(1200, 5);
      expect(rows.heights[row]).toBeGreaterThan(150);
      expect(rows.heights[row]).toBeLessThan(270);
      expect(rows.tops[row + 1] - rows.tops[row]).toBeCloseTo(
        rows.heights[row] + (row === count - 1 ? 0 : 8),
        5,
      );
    }
  });

  it('keeps every photo its own shape', () => {
    const rows = photoRows(mixed, box);
    for (const index of [0, 1, 777, 4999]) {
      const high = rows.heights[rowOf(rows, index)];
      expect(rows.widths[index] / high).toBeCloseTo(mixed[index], 5);
    }
  });

  it('doesn’t stretch a few photos, nor let one spill', () => {
    const few = photoRows([1.5, 1.5], box);
    expect(few.heights).toEqual([200]);
    // A panorama, a strip and a damaged shape are cards all the same.
    const odd = photoRows([40, 0.01, Number.NaN, 0], { ...box, width: 300 });
    for (let i = 0; i < 4; i++) {
      expect(odd.lefts[i] + odd.widths[i]).toBeLessThanOrEqual(300 + 1e-6);
      expect(odd.widths[i]).toBeGreaterThan(20);
    }
    expect(photoRows([], box).heights).toEqual([]);
    expect(photoRows([1], { ...box, width: 0 }).heights).toEqual([]);
  });

  it('finds the rows on the screen', () => {
    const rows = photoRows(mixed, box);
    const [first, end] = rowsBetween(rows, 5000, 5800);
    expect(rows.tops[first]).toBeLessThanOrEqual(5000);
    expect(rows.tops[first + 1]).toBeGreaterThan(5000);
    expect(rows.tops[end - 1]).toBeLessThanOrEqual(5800);
    expect(rows.tops[end]).toBeGreaterThan(5800);
    expect(rowsBetween(rows, -500, 100)[0]).toBe(0);
    expect(rowsBetween(rows, 1e9, 2e9)[1]).toBe(rows.heights.length);
  });

  it('goes with the arrows to the next, and to the one over or under', () => {
    const rows = photoRows([1, 1, 1, 1, 1, 1], {
      width: 300,
      height: 100,
      gap: 0,
    });
    expect(rows.starts).toEqual([0, 3, 6]);
    expect(stepTo(rows, 2, 'right')).toBe(3);
    expect(stepTo(rows, 0, 'left')).toBe(0);
    expect(stepTo(rows, 5, 'right')).toBe(5);
    expect(stepTo(rows, 1, 'down')).toBe(4);
    expect(stepTo(rows, 5, 'up')).toBe(2);
    expect(stepTo(rows, 1, 'up')).toBe(1);
  });

  it('lays out thousands at once', () => {
    const from = performance.now();
    photoRows(mixed, box);
    expect(performance.now() - from).toBeLessThan(50);
  });
});
