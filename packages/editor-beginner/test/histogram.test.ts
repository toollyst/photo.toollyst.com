import type { LevelCounts } from '@photo/engine';
import { parametricTable } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  areaPath,
  heightFor,
  isEmpty,
  isOneColor,
  lostIn,
  lowest,
  movedBy,
} from '../src/shared/lib/histogram';

/** A picture's levels, every channel the same, from pixels at each level. */
function counted(at: Record<number, number>): LevelCounts {
  const bins = new Uint32Array(256);
  for (const [level, count] of Object.entries(at)) bins[Number(level)] = count;
  const shown = Object.values(at).reduce((sum, count) => sum + count, 0);
  return {
    luma: bins,
    red: bins,
    green: bins,
    blue: bins,
    shown,
    read: shown,
    shadows: at[0] ?? 0,
    highlights: at[255] ?? 0,
  };
}
const spreadOver = (from: number, to: number, count: number) =>
  Object.fromEntries(
    Array.from({ length: to - from }, (_, i) => [from + i, count]),
  );

describe('how tall the histogram is drawn', () => {
  test('by its tallest level between black and white', () => {
    const counts = counted({ 0: 9000, ...spreadOver(20, 220, 100), 255: 9000 });
    expect(heightFor([counts.red], counts.shown)).toBe(100);
  });

  test('but no taller than a share of the picture: a white background never flattens the rest', () => {
    // The background a little off white, so leaving out the ends isn't enough.
    const counts = counted({ ...spreadOver(20, 220, 100), 247: 40_000 });
    const tallest = heightFor([counts.red], counts.shown);
    expect(tallest).toBeLessThan(2000);
    expect(100 / tallest).toBeGreaterThan(0.1);
  });

  test('and by that share alone when every pixel is lost', () => {
    const counts = counted({ 0: 500, 255: 500 });
    expect(heightFor([counts.red], counts.shown)).toBeGreaterThan(0);
  });
});

describe('the drawn shape', () => {
  test('has nothing where a level has no pixels, and stops at the top', () => {
    const bins = [0, 0, 5, 20, 0, 10];
    expect(areaPath(bins, 10)).toBe(
      'M2 1000V500H3V0H4V1000Z' + 'M5 1000V0H6V1000Z',
    );
    expect(areaPath([0, 0], 10)).toBe('');
  });

  test('of channels together is the lower of them at every level', () => {
    expect(lowest([Uint32Array.of(3, 0, 5), [1, 4, 5], [2, 9, 0]])).toEqual([
      1, 0, 0,
    ]);
  });
});

describe('levels moved by a table', () => {
  const table = parametricTable({
    shadows: 0,
    darks: 60,
    lights: -40,
    highlights: 0,
    splits: [25, 50, 75],
  });

  test('stand at the level the engine puts them', () => {
    const bins = counted({ 128: 7 }).luma;
    const moved = movedBy(bins, table);
    expect(moved.findIndex((count) => count > 0)).toBe(table[128]);
    expect(moved[table[128]]).toBe(7);
    expect(moved.filter((count) => count > 0)).toHaveLength(1);
  });

  test('have no holes where the table spreads neighbors apart', () => {
    const steep = Uint8ClampedArray.from({ length: 256 }, (_, v) => v * 3);
    const moved = movedBy(counted({ 10: 6, 11: 12, 30: 4 }).luma, steep);
    expect([30, 31, 32, 33].map((v) => moved[v])).toEqual([6, 8, 10, 12]);
    // Levels that weren't neighbors stay apart.
    expect(moved[60]).toBe(0);
    expect(moved[90]).toBe(4);
  });
});

describe('what is lost', () => {
  test('which channels, by end', () => {
    const none = counted({ 10: 5 });
    expect(lostIn(none, 'shadows')).toEqual([]);
    const some = {
      ...none,
      red: counted({ 255: 3 }).red,
      green: counted({ 255: 1, 0: 2 }).red,
    };
    expect(lostIn(some, 'highlights')).toEqual(['red', 'green']);
    expect(lostIn(some, 'shadows')).toEqual(['green']);
  });
});

describe('a picture with nothing of a photo in it', () => {
  test('is one color, or clear', () => {
    expect(isOneColor(counted({ 255: 900 }))).toBe(true);
    expect(isOneColor(counted({}))).toBe(true);
    expect(isOneColor(counted({ 255: 900, 254: 1 }))).toBe(false);
  });

  test('has nothing to show where nothing shows, or all of a blank bottom is black or white', () => {
    expect(isEmpty(counted({}), false)).toBe(true);
    expect(isEmpty(counted({ 255: 900 }), true)).toBe(true);
    // A photo pushed all the way is really lost: that is to be seen.
    expect(isEmpty(counted({ 255: 900 }), false)).toBe(false);
    expect(isEmpty(counted({ 255: 900, 90: 4 }), true)).toBe(false);
  });
});
