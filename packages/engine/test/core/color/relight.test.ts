import { describe, expect, test } from 'vitest';

import {
  colorStats,
  lit,
  relight,
  relightGains,
} from '../../../src/core/color/color-match';

const plain = (rgb: readonly number[]) => ({
  width: 4,
  height: 4,
  data: Uint8ClampedArray.from(
    { length: 64 },
    (_, i) => [...rgb, 255][i % 4] as number,
  ),
});

const statsOf = (rgb: readonly number[]) => {
  const stats = colorStats(plain(rgb), false);
  if (!stats) throw new Error('no stats');
  return stats;
};

const BLUE = statsOf([120, 160, 220]);
const SUNSET = statsOf([230, 130, 70]);
const NIGHT = statsOf([20, 26, 50]);
const ALL = { light: 1, color: 1 };

describe('a scene lit by another sky', () => {
  test('is as it was under the same one, or with none of either', () => {
    for (const gain of relightGains(BLUE, BLUE, ALL)) {
      expect(gain).toBeCloseTo(1, 6);
    }
    for (const gain of relightGains(BLUE, SUNSET, { light: 0, color: 0 })) {
      expect(gain).toBeCloseTo(1, 6);
    }
  });

  test('is of its color, and no brighter for that', () => {
    const [red, green, blue] = relightGains(BLUE, SUNSET, {
      light: 0,
      color: 1,
    });
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
    expect(0.2126 * red + 0.7152 * green + 0.0722 * blue).toBeCloseTo(1, 6);
  });

  test('is darker under a darker one, but never lost in it', () => {
    const gains = relightGains(BLUE, NIGHT, { light: 1, color: 0 });
    expect(gains[0]).toBeCloseTo(gains[2], 6);
    expect(gains[0]).toBeCloseTo(1 / 6, 6);
  });

  test('stronger light nears white, never passes it, and keeps what is brighter brighter', () => {
    let last = 0;
    for (let light = 0; light <= 1; light += 0.01) {
      const now = lit(light, 4);
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now).toBeLessThanOrEqual(1);
      last = now;
    }
    expect(lit(0.001, 4)).toBeCloseTo(0.004, 4);
    expect(lit(0.5, 0.25)).toBe(0.125);
  });

  test('is lit pixel by pixel, what shows through as it was', () => {
    const { data } = plain([100, 100, 100]);
    data[3] = 40;
    relight(data, relightGains(BLUE, SUNSET, ALL));
    expect(data[0]).toBeGreaterThan(data[2]);
    expect(data[3]).toBe(40);
  });
});
