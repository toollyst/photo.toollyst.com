import { describe, expect, it } from 'vitest';
import { fillBox, isSmall, strokeBox } from '../../src/layers/mark-box';
import type { VectorMark, VectorStroke } from '../../src/layers/vector';

/*
 * Where a mark lands, and whether it is small enough to be drawn finely
 * (R-01): by the corners it has, not the longest its stroke allows.
 */

const IDENTITY = [1, 0, 0, 1, 0, 0] as const;
const triangle = (tip: number): VectorMark => ({
  trace: (to) => {
    to.moveTo(0, 0);
    to.lineTo(40, -tip);
    to.lineTo(40, tip);
    to.closePath();
  },
  fill: { type: 'color', color: '#000000' },
});
const stroke = (miterLimit: number): VectorStroke => ({
  color: '#000000',
  width: 2,
  join: 'miter',
  miterLimit,
});

describe('the box of a mark', () => {
  it('holds its fill, two pixels round it', () => {
    expect(fillBox(triangle(20), [...IDENTITY])).toEqual({
      x: -2,
      y: -22,
      width: 44,
      height: 44,
    });
  });

  it('holds the corners its outline has, whatever its limit allows', () => {
    const box = strokeBox(triangle(20), stroke(100), [...IDENTITY]);
    // The tip, 53° wide, reaches 2.24 half widths; twice as wide, 4.5.
    expect(box?.x).toBeCloseTo(-2 - 2 * 2.236, 2);
    expect(isSmall(box)).toBe(true);
    // A thin one reaches as far as it does, until its limit cuts it off.
    const thin = strokeBox(triangle(1), stroke(100), [...IDENTITY]);
    expect(thin?.x).toBeCloseTo(-2 - 2 * 40.01, 1);
    const cut = strokeBox(triangle(1), stroke(10), [...IDENTITY]);
    expect(cut?.x).toBeGreaterThan(-10);
  });

  it('is as large as it lands', () => {
    expect(isSmall(fillBox(triangle(20), [7, 0, 0, 1, 0, 0]))).toBe(false);
    expect(isSmall(null)).toBe(false);
  });
});
