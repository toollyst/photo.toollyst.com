import { describe, expect, it } from 'vitest';

import {
  type Calibration,
  calibratedLight,
  calibratePixels,
  calibrationMatrix,
  shadowShare,
  shadowsTintOf,
} from '../../../src/core/color/calibration';
import { transform } from '../../../src/core/color/color-space';
import { COLORS, finite } from '../../adjust/past-white';

const PLAIN: Calibration = {
  shadowsTint: 0,
  redHue: 0,
  redSaturation: 0,
  greenHue: 0,
  greenSaturation: 0,
  blueHue: 0,
  blueSaturation: 0,
};

const calibrated = (rgb: number[], settings: Partial<Calibration>) => {
  const data = Uint8ClampedArray.from([...rgb, 255]);
  calibratePixels(data, { ...PLAIN, ...settings });
  return [...data.slice(0, 3)];
};

describe('calibration', () => {
  it('changes nothing at zero, and keeps white white whatever it does', () => {
    expect(calibrated([200, 40, 90], {})).toEqual([200, 40, 90]);
    const m = calibrationMatrix({
      ...PLAIN,
      redHue: 80,
      greenSaturation: -60,
      blueHue: -100,
      blueSaturation: 100,
    });
    transform(m, [1, 1, 1]).forEach((value) => {
      expect(value).toBeCloseTo(1, 6);
    });
    expect(
      calibrated([255, 255, 255], { redHue: 100, shadowsTint: 100 }),
    ).toEqual([255, 255, 255]);
  });

  it('turns the red primary towards orange, and back towards magenta', () => {
    const [, warmer] = calibrated([200, 30, 30], { redHue: 100 });
    const [, , cooler] = calibrated([200, 30, 30], { redHue: -100 });
    expect(warmer).toBeGreaterThan(30);
    expect(cooler).toBeGreaterThan(30);
  });

  it('pushes a primary’s saturation without touching grays', () => {
    const spread = (rgb: number[]) => Math.max(...rgb) - Math.min(...rgb);
    const blue = [40, 60, 200];
    expect(spread(calibrated(blue, { blueSaturation: 100 }))).toBeGreaterThan(
      spread(calibrated(blue, {})),
    );
    expect(spread(calibrated(blue, { blueSaturation: -100 }))).toBeLessThan(
      spread(blue),
    );
    for (const value of [30, 128, 220]) {
      const gray = calibrated([value, value, value], {
        redSaturation: 100,
        greenHue: -70,
        blueSaturation: -100,
      });
      expect(spread(gray)).toBeLessThanOrEqual(1);
    }
  });

  it('tints the shadows magenta or green, most in the darkest', () => {
    const [r, g, b] = calibrated([40, 40, 40], { shadowsTint: 100 });
    expect(g).toBeLessThan(r);
    expect(g).toBeLessThan(b);
    const [, greener] = calibrated([40, 40, 40], { shadowsTint: -100 });
    expect(greener).toBeGreaterThan(40);
    const dark = calibrated([40, 40, 40], { shadowsTint: 100 });
    const light = calibrated([200, 200, 200], { shadowsTint: 100 });
    expect(dark[0] - dark[1]).toBeGreaterThan(light[0] - light[1]);
  });

  it('tints none from white on, light past white too (RT-128)', () => {
    expect(shadowShare(0)).toBe(1);
    expect(shadowShare(-2)).toBe(1);
    expect(shadowShare(1)).toBe(0);
    // Past white `1 − ∛y` is negative: squared, it tinted the brightest
    // light again (on the GPU a negative base to a power is NaN).
    expect(shadowShare(8)).toBe(0);
    expect(shadowShare(27)).toBe(0);
  });

  it('calibrates light past white in floats, never NaN (RT-128)', () => {
    const settings = {
      ...PLAIN,
      shadowsTint: 80,
      redHue: 40,
      blueSaturation: -60,
    };
    const m = calibrationMatrix(settings);
    const tint = shadowsTintOf(settings);
    for (const color of COLORS) {
      expect(finite(calibratedLight(color, m, tint))).toBe(true);
    }
    // A bright gray: no tint there, and the primaries keep gray gray.
    for (const v of calibratedLight([4, 4, 4], m, tint)) {
      expect(v).toBeCloseTo(4, 6);
    }
  });
});
