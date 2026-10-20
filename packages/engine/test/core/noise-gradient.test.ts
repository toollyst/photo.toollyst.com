import { describe, expect, it } from 'vitest';

import { fieldAt } from '../../src/core/gradient-field';
import { type NoiseGradient, noiseRamp } from '../../src/core/noise-gradient';
import { noiseGradientOf } from '../../src/layers/noise-gradient';

const BASE: NoiseGradient = {
  roughness: 50,
  model: 'rgb',
  low: [0, 0, 0],
  high: [100, 100, 100],
  restrict: false,
  transparency: false,
  seed: 1,
};

/** How much a ramp changes from each color to the next, summed. */
const travel = (ramp: Uint8ClampedArray) => {
  let sum = 0;
  for (let i = 4; i < ramp.length; i++) {
    if (i % 4 !== 3) sum += Math.abs(ramp[i] - ramp[i - 4]);
  }
  return sum;
};

describe('a noise gradient', () => {
  it('is the same for a seed and another for the next', () => {
    expect(noiseRamp(BASE)).toEqual(noiseRamp(BASE));
    expect(noiseRamp({ ...BASE, seed: 2 })).not.toEqual(noiseRamp(BASE));
  });

  it('is rougher with roughness', () => {
    expect(travel(noiseRamp({ ...BASE, roughness: 100 }))).toBeGreaterThan(
      travel(noiseRamp({ ...BASE, roughness: 0 })) * 3,
    );
  });

  it('keeps each channel in its range, and is opaque unless asked', () => {
    const ramp = noiseRamp({ ...BASE, low: [50, 0, 0], high: [100, 0, 20] });
    for (let i = 0; i < 256; i++) {
      expect(ramp[i * 4]).toBeGreaterThanOrEqual(127);
      expect(ramp[i * 4 + 1]).toBe(0);
      expect(ramp[i * 4 + 2]).toBeLessThanOrEqual(52);
      expect(ramp[i * 4 + 3]).toBe(255);
    }
    const seeThrough = noiseRamp({ ...BASE, transparency: true });
    expect(
      new Set(Array.from({ length: 256 }, (_, i) => seeThrough[i * 4 + 3]))
        .size,
    ).toBeGreaterThan(20);
  });

  it('wanders in HSB and Lab, and restricts saturation', () => {
    // HSB with no saturation is grey all the way.
    const grey = noiseRamp({ ...BASE, model: 'hsb', high: [100, 0, 100] });
    for (let i = 0; i < 256; i++) {
      expect(grey[i * 4]).toBe(grey[i * 4 + 1]);
      expect(grey[i * 4 + 1]).toBe(grey[i * 4 + 2]);
    }
    const lab = noiseRamp({
      ...BASE,
      model: 'lab',
      low: [60, 50, 50],
      high: [60, 50, 50],
    });
    // L 60, a and b at the middle: a mid grey.
    expect(Math.abs(lab[0] - lab[2])).toBeLessThan(6);
    const vivid = noiseRamp({ ...BASE, model: 'hsb', low: [0, 100, 100] });
    const tame = noiseRamp({
      ...BASE,
      model: 'hsb',
      low: [0, 100, 100],
      restrict: true,
    });
    const saturation = (ramp: Uint8ClampedArray, i: number) => {
      const [r, g, b] = ramp.slice(i * 4, i * 4 + 3);
      const max = Math.max(r, g, b);
      return max ? (max - Math.min(r, g, b)) / max : 0;
    };
    expect(saturation(vivid, 100)).toBeGreaterThan(0.95);
    for (let i = 0; i < 256; i += 15)
      expect(saturation(tame, i)).toBeLessThanOrEqual(0.81);
  });

  it('runs along a linear or radial field', () => {
    const linear = {
      shape: 'linear' as const,
      cx: 50,
      cy: 50,
      direction: 0,
      length: 50,
    };
    expect(fieldAt(linear, 0, 50)).toBeCloseTo(0);
    expect(fieldAt(linear, 50, 10)).toBeCloseTo(0.5);
    expect(fieldAt(linear, 100, 50)).toBeCloseTo(1);
    const radial = { ...linear, shape: 'radial' as const };
    expect(fieldAt(radial, 50, 50)).toBe(0);
    expect(fieldAt(radial, 50, 75)).toBeCloseTo(0.5);
  });
});

describe('a layer’s noise gradient', () => {
  it('is read from its values only when its type is noise', () => {
    expect(noiseGradientOf({ gradientType: 'solid' })).toBeNull();
    expect(
      noiseGradientOf({
        gradientType: 'noise',
        colorModel: 'lab',
        low2: 40,
        seed: 9,
      }),
    ).toEqual({
      ...BASE,
      model: 'lab',
      low: [0, 40, 0],
      seed: 9,
    });
  });
});
