import { describe, expect, it } from 'vitest';

import {
  autoTone,
  autoWhiteBalance,
  pictureStats,
} from '../../../src/core/color/auto-settings';

/** RGBA pixels: `count` of each color. */
function pixels(...runs: [number, [number, number, number]][]) {
  const total = runs.reduce((sum, [count]) => sum + count, 0);
  const data = new Uint8ClampedArray(total * 4);
  let at = 0;
  for (const [count, [r, g, b]] of runs) {
    for (let i = 0; i < count; i++, at += 4) data.set([r, g, b, 255], at);
  }
  return data;
}

/** A picture's stats, which it has. */
function statsOf(data: Uint8ClampedArray) {
  const stats = pictureStats(data);
  if (!stats) throw new Error('nothing shows');
  return stats;
}

/** Adjust's temperature and tint on a color, as its tables move it. */
const balanced = (
  [r, g, b]: number[],
  { temperature, tint }: { temperature: number; tint: number },
) => [r + temperature * 0.4, g - tint * 0.4, b - temperature * 0.4];

describe('Auto', () => {
  it('makes near-gray pixels gray: a blue cast warmed, a green one made magenta', () => {
    const blue = statsOf(pixels([60, [100, 110, 140]], [40, [160, 170, 200]]));
    const wb = autoWhiteBalance(blue);
    expect(wb.temperature).toBeGreaterThan(30);
    const [r, , b] = balanced(blue.gray, wb);
    expect(Math.abs(r - b)).toBeLessThan(2);

    const green = autoWhiteBalance(statsOf(pixels([10, [120, 150, 120]])));
    expect(green.tint).toBeGreaterThan(50);
    expect(green.temperature).toBe(0);
  });

  it('reads a colorful subject on gray as no cast', () => {
    const stats = statsOf(
      pixels([50, [128, 128, 128]], [30, [230, 30, 30]], [20, [30, 200, 40]]),
    );
    const wb = autoWhiteBalance(stats);
    expect(Math.abs(wb.temperature)).toBeLessThan(8);
    expect(Math.abs(wb.tint)).toBeLessThan(8);
  });

  it('stretches a flat, dull picture and brings back a bright one', () => {
    const flat = autoTone(
      statsOf(pixels([50, [70, 72, 75]], [50, [120, 118, 122]])),
    );
    expect(flat.whites).toBeGreaterThan(30);
    expect(flat.blacks).toBeLessThan(-30);
    expect(flat.contrast).toBeGreaterThan(10);
    expect(flat.vibrance).toBeGreaterThan(20);
    expect(flat.highlights).toBe(0);

    const bright = autoTone(
      statsOf(pixels([60, [245, 245, 245]], [40, [5, 5, 5]])),
    );
    expect(bright.highlights).toBeLessThan(-50);
    expect(bright.shadows).toBeGreaterThan(30);
    expect(bright.contrast).toBeLessThan(0);
  });

  it('reads nothing from a clear picture', () => {
    expect(pictureStats(new Uint8ClampedArray(16))).toBeNull();
  });
});
