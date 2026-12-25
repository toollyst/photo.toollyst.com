import { describe, expect, it } from 'vitest';

import type { EdgeView } from '../../src/selection/edge';
import { paintOf, seenMask } from '../../src/selection/painted';

/*
 * What a press would select, painted over the photo: how much of what is
 * under each of the screen's pixels is in it, and the paint, which shows on
 * any picture.
 */

const view = (more: Partial<EdgeView>): EdgeView => ({
  width: 4,
  height: 4,
  left: 0,
  top: 0,
  scaleX: 1,
  scaleY: 1,
  line: 2,
  ...more,
});

const rows = (mask: ArrayLike<number>, width: number) =>
  Array.from({ length: mask.length / width }, (_, y) =>
    Array.from({ length: width }, (_, x) => mask[y * width + x]),
  );

describe('a mask as the screen shows it', () => {
  const half = Uint8Array.from([0, 0, 255, 255, 0, 0, 255, 255]);

  it('is the picture’s pixels, large as they show', () => {
    const seen = seenMask(
      half,
      { width: 4, height: 2 },
      view({ width: 6, height: 2, left: -2, scaleX: 2, scaleY: 2 }),
    );
    expect(rows(seen, 6)).toEqual([
      [0, 0, 255, 255, 255, 255],
      [0, 0, 255, 255, 255, 255],
    ]);
  });

  it('is how much of several is in, where one shows them', () => {
    const lines = Uint8Array.from({ length: 16 }, (_, i) => (i % 2 ? 255 : 0));
    const seen = seenMask(
      lines,
      { width: 8, height: 2 },
      view({ width: 4, height: 1, scaleX: 0.5, scaleY: 0.5 }),
    );
    for (const value of seen) expect(Math.abs(value - 127)).toBeLessThan(2);
  });

  it('has nothing past the picture', () => {
    const all = new Uint8Array(4).fill(255);
    const seen = seenMask(
      all,
      { width: 2, height: 2 },
      view({ left: 1, top: 1 }),
    );
    expect(rows(seen, 4)).toEqual([
      [0, 0, 0, 0],
      [0, 255, 255, 0],
      [0, 255, 255, 0],
      [0, 0, 0, 0],
    ]);
  });
});

describe('the paint', () => {
  it('is thin inside, its color where it ends and white round that', () => {
    const mask = new Uint8ClampedArray(49);
    for (let y = 1; y < 6; y++) mask.fill(255, y * 7 + 1, y * 7 + 6);
    const paint = paintOf(mask, { width: 7, height: 7 }, [10, 20, 30], 1);
    const at = (x: number, y: number) => [
      ...paint.subarray((y * 7 + x) * 4, (y * 7 + x + 1) * 4),
    ];
    expect(at(0, 3)).toEqual([255, 255, 255, 255]);
    expect(at(1, 3)).toEqual([10, 20, 30, 255]);
    expect(at(3, 3)).toEqual([10, 20, 30, 102]);
  });

  it('is nothing where nothing is in', () => {
    const paint = paintOf(
      new Uint8ClampedArray(9),
      { width: 3, height: 3 },
      [1, 2, 3],
      1,
    );
    expect(paint.every((value) => value === 0)).toBe(true);
  });

  it('is as faint as what it is of where that fades out', () => {
    const mask = new Uint8ClampedArray(3).fill(50);
    const paint = paintOf(mask, { width: 3, height: 1 }, [1, 2, 3], 1);
    expect(paint[3]).toBe(20);
  });
});
