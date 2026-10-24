import { describe, expect, it } from 'vitest';

import { type HueSettings, hueColor } from '../../src/layers/hue/color';
import { COLORS, darkened, finite, flipped } from '../adjust/past-white';

/*
 * Hue's change of a color in floats: the exact result the GPU is measured
 * against (G3). A saturation pushed past HSL's 1 leaves sRGB and comes
 * back when it is lowered again (G2).
 */

const SHIFT: HueSettings = {
  mode: 'shift',
  shift: 0,
  saturation: 0,
  color: 0,
  strength: 0,
  lightness: 0,
};

const close = (a: readonly number[], b: readonly number[], digits = 9) => {
  for (const [i, v] of a.entries()) expect(v).toBeCloseTo(b[i], digits);
};

describe('hueColor', () => {
  it('turns the hue round the wheel', () => {
    close(hueColor([1, 0, 0], { ...SHIFT, shift: 120 }), [0, 1, 0]);
    close(hueColor([1, 0, 0], { ...SHIFT, shift: -120 }), [0, 0, 1]);
    close(hueColor([0.4, 0.4, 0.4], { ...SHIFT, shift: 77 }), [0.4, 0.4, 0.4]);
  });

  it('keeps a saturation pushed past 1, and brings the color back', () => {
    const color = [0.8, 0.3, 0.2];
    const up = hueColor(color, { ...SHIFT, saturation: 100 });
    // Past sRGB: the 8-bit renderer clips it there.
    expect(Math.min(...up) < 0 || Math.max(...up) > 1).toBe(true);
    close(hueColor(up, { ...SHIFT, saturation: -50 }), color);
  });

  it('colorizes with one hue and saturation, lightness kept or moved', () => {
    const gray = [0.5, 0.5, 0.5];
    close(
      hueColor(gray, { ...SHIFT, mode: 'colorize', color: 0, strength: 100 }),
      [1, 0, 0],
    );
    close(
      hueColor(gray, {
        ...SHIFT,
        mode: 'colorize',
        color: 240,
        strength: 0,
        lightness: 50,
      }),
      [0.75, 0.75, 0.75],
    );
  });
});

describe('hueColor past black and white (RT-136)', () => {
  it('never lowers light past white when Lightness goes up', () => {
    for (const lightness of [10, 50, 100]) {
      for (const color of COLORS) {
        const out = hueColor(color, { ...SHIFT, lightness });
        expect(finite(out)).toBe(true);
        expect(darkened(color, out)).toBeLessThan(1e-9);
        expect(flipped(color, out)).toBe(false);
      }
    }
    // At +100 everything is white or brighter.
    const out = hueColor([3, 0.5, 1.2], { ...SHIFT, lightness: 100 });
    expect(out[0]).toBeCloseTo(3, 9);
    expect(Math.min(...out)).toBeCloseTo(1, 9);
  });

  it('never raises a value when Lightness goes down, nor flips a hue', () => {
    for (const lightness of [-10, -50, -100]) {
      for (const color of COLORS) {
        const out = hueColor(color, { ...SHIFT, lightness });
        expect(finite(out)).toBe(true);
        out.forEach((v, c) => {
          expect(v).toBeLessThanOrEqual(color[c] + 1e-9);
        });
        expect(flipped(color, out)).toBe(false);
      }
    }
  });

  it('keeps the color of a pixel whose most and least add up to 2', () => {
    // HSL has no room for chroma there: its saturation lost the color.
    close(hueColor([1.5, 0.5, 0.5], { ...SHIFT, shift: 120 }), [0.5, 1.5, 0.5]);
    close(
      hueColor([1.5, 0.5, 0.5], { ...SHIFT, saturation: 50 }),
      [1.75, 0.25, 0.25],
    );
  });

  it('turns and saturates any color and brings it back', () => {
    for (const color of COLORS) {
      const there = hueColor(color, { ...SHIFT, shift: 70, saturation: 25 });
      expect(finite(there)).toBe(true);
      close(
        hueColor(there, { ...SHIFT, shift: -70, saturation: -20 }),
        color,
        6,
      );
    }
  });

  it('colorizes light past white as light, never with the complement', () => {
    for (const color of COLORS) {
      const out = hueColor(color, {
        ...SHIFT,
        mode: 'colorize',
        color: 0,
        strength: 80,
      });
      expect(finite(out)).toBe(true);
      // Red or gray, never cyan.
      expect(out[0]).toBeGreaterThanOrEqual(Math.max(out[1], out[2]) - 1e-9);
    }
  });
});
