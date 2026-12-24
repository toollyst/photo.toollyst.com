import { describe, expect, it } from 'vitest';
import { workBands } from '../../src/render/gpu/by-work';

describe('rows cut by the work in them', () => {
  const bands = (width: number, height: number, reads: number) =>
    workBands(height, { reads: width * reads, pixels: width });

  it('go over every row once, whole workgroups of them', () => {
    for (const [width, height, reads] of [
      [6000, 4000, 199],
      [6000, 4001, 313],
      [16384, 16384, 264],
      [1, 1, 1],
      [300, 17, 5],
    ]) {
      let next = 0;
      for (const { y, rows } of bands(width, height, reads)) {
        expect(y).toBe(next);
        expect(y % 16).toBe(0);
        expect(rows).toBeGreaterThan(0);
        next = y + rows;
      }
      expect(next).toBe(height);
    }
  });

  it('read a billion pixels at the most, and go over 12 million', () => {
    for (const reads of [1, 4, 199, 264, 1000]) {
      for (const { rows } of bands(6000, 4000, reads)) {
        expect(rows * 6000 * reads).toBeLessThanOrEqual(1e9);
        expect(rows * 6000).toBeLessThanOrEqual(12e6);
      }
    }
    // A preview in one go, 24 MP of a wide iris in a few.
    expect(bands(2048, 1365, 199)).toHaveLength(1);
    expect(bands(6000, 4000, 199)).toHaveLength(5);
  });

  it('are a workgroup’s rows at the least, however much there is in them', () => {
    expect(bands(16384, 40, 1e6)).toHaveLength(3);
  });
});
