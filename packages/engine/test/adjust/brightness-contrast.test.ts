import { describe, expect, it } from 'vitest';

import {
  brightenPixels,
  brightnessCurve,
  isNeutralBrightness,
} from '../../src/adjust/brightness-contrast';

const at = (brightness: number, contrast: number, legacy = false) => {
  const curve = brightnessCurve({ brightness, contrast, legacy });
  return (v: number) => curve(v / 255) * 255;
};

describe('Brightness/Contrast', () => {
  it('is within half a level, on average, of what Photoshop makes', () => {
    // Levels read off pictures Photoshop made, every 24th from 12 (from
    // 108 and 84 where the picture showed no darker ones).
    const made: [number, number, number, number[]][] = [
      [-95, -50, 12, [9, 26, 42, 57, 71, 84, 98, 112, 127, 149]],
      [-31, 47, 108, [79, 103, 129, 157, 185]],
      [23, 70, 84, [85, 123, 163, 195, 220, 237, 248]],
      [150, -21, 12, [35, 97, 150, 194, 222, 238, 247, 251, 254, 254]],
    ];
    for (const [brightness, contrast, from, levels] of made) {
      const curve = at(brightness, contrast);
      const apart = levels.map((to, i) => Math.abs(curve(from + 24 * i) - to));
      const mean = apart.reduce((sum, n) => sum + n) / apart.length;
      expect(mean, `${brightness}, ${contrast}`).toBeLessThan(0.5);
    }
  });

  it('leaves black, white and the light past them where they are', () => {
    for (const [b, c] of [
      [80, 50],
      [-120, -50],
    ]) {
      const curve = brightnessCurve({
        brightness: b,
        contrast: c,
        legacy: false,
      });
      for (const v of [-0.4, 0, 1, 2.5]) expect(curve(v)).toBe(v);
    }
  });

  it('rises all the way, and darkens by as much as it brightens', () => {
    for (const brightness of [-150, -60, 20, 100, 150]) {
      const curve = at(brightness, 0);
      let last = -1;
      for (let v = 0; v < 256; v++) {
        expect(curve(v)).toBeGreaterThan(last);
        last = curve(v);
        expect(at(-brightness, 0)(curve(v))).toBeCloseTo(v, 2);
      }
    }
  });

  it('adds the same to every tone and turns the line, the legacy way', () => {
    expect(at(20, 0, true)(100)).toBeCloseTo(120, 9);
    expect(at(0, 50, true)(137)).toBeCloseTo(147, 9);
    expect(at(0, -50, true)(147)).toBeCloseTo(137, 9);
    const data = Uint8ClampedArray.from([126, 128, 255, 90]);
    brightenPixels(data, { brightness: 0, contrast: 100, legacy: true });
    expect([...data]).toEqual([0, 255, 255, 90]);
    expect(
      isNeutralBrightness({ brightness: 0, contrast: 0, legacy: true }),
    ).toBe(true);
  });
});
