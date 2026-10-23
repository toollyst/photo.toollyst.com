import { describe, expect, it } from 'vitest';

import { type HueSettings, hueColor } from '../../src/layers/hue/color';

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
