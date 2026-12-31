import { describe, expect, it } from 'vitest';
import { type RepeatSettings, repeatMaps } from '../../../src/core/path/repeat';
import { applyAffine } from '../../../src/core/place/affine';

const SIZE = { width: 200, height: 100 };
const BOX = { x: 10, y: 10, width: 20, height: 10 };
const BASE: RepeatSettings = {
  mode: 'radial',
  count: 4,
  x: 50,
  y: 50,
  turn: true,
  columns: 3,
  rows: 2,
  gapX: 0,
  gapY: 0,
  stagger: 'none',
  axis: 90,
};

const near = (a: number[], b: number[]) =>
  a.every((value, i) => Math.abs(value - b[i]) < 1e-9);

describe('repeatMaps', () => {
  it('goes round the center, the artwork first', () => {
    const maps = repeatMaps(BASE, SIZE, BOX);
    expect(maps).toHaveLength(4);
    expect(near(applyAffine(maps[0], 20, 15), [20, 15])).toBe(true);
    // A quarter turn about (100, 50): (20, 15) → (135, -30).
    expect(near(applyAffine(maps[1], 20, 15), [135, -30])).toBe(true);
    // Upright copies only move: the box's middle lands where it turns to.
    const upright = repeatMaps({ ...BASE, turn: false }, SIZE, BOX);
    expect(near(upright[1], [1, 0, 0, 1, 115, -45])).toBe(true);
  });

  it('tiles a grid by the artwork’s size and the gap, staggered on asking', () => {
    const maps = repeatMaps({ ...BASE, mode: 'grid', gapX: 5 }, SIZE, BOX);
    expect(maps).toHaveLength(6);
    // A step across is the box (20) and 5% of the shorter side (5).
    expect(maps[1]).toEqual([1, 0, 0, 1, 25, 0]);
    expect(maps[3]).toEqual([1, 0, 0, 1, 0, 10]);
    const bricks = repeatMaps(
      { ...BASE, mode: 'grid', stagger: 'rows' },
      SIZE,
      BOX,
    );
    expect(bricks[3]).toEqual([1, 0, 0, 1, 10, 10]);
  });

  it('mirrors across an upright or a slanted line', () => {
    const [, upright] = repeatMaps({ ...BASE, mode: 'mirror' }, SIZE, BOX);
    expect(near(applyAffine(upright, 20, 15), [180, 15])).toBe(true);
    const [, across] = repeatMaps(
      { ...BASE, mode: 'mirror', axis: 0 },
      SIZE,
      BOX,
    );
    expect(near(applyAffine(across, 20, 15), [20, 85])).toBe(true);
  });

  it('draws every copy its settings ask for: a 50 × 50 grid is 2500 (was cut at 400)', () => {
    expect(
      repeatMaps({ ...BASE, mode: 'grid', columns: 50, rows: 50 }, SIZE, BOX),
    ).toHaveLength(2500);
  });
});
