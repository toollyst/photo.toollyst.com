import { describe, expect, it } from 'vitest';

import { hsbOf, labOf } from '../../src/core/color/color-space';

const near = (a: readonly number[], b: readonly number[], within = 0.15) =>
  a.every((value, i) => Math.abs(value - b[i]) <= within);

describe('labOf', () => {
  it('says sRGB colors in D50 Lab as Photoshop does', () => {
    expect(near(labOf(255, 255, 255), [100, 0, 0], 0.01)).toBe(true);
    expect(near(labOf(0, 0, 0), [0, 0, 0], 0.01)).toBe(true);
    expect(near(labOf(255, 0, 0), [54.29, 80.8, 69.89])).toBe(true);
    expect(near(labOf(0, 0, 255), [29.57, 68.3, -112.03], 0.3)).toBe(true);
    const grey = labOf(128, 128, 128);
    expect(near(grey, [53.59, 0, 0], 0.05)).toBe(true);
  });
});

describe('hsbOf', () => {
  it('gives hue in degrees and saturation, brightness in percent', () => {
    expect(hsbOf(255, 0, 0)).toEqual([0, 100, 100]);
    expect(hsbOf(0, 255, 0)).toEqual([120, 100, 100]);
    expect(hsbOf(0, 0, 255)).toEqual([240, 100, 100]);
    expect(hsbOf(255, 0, 255)).toEqual([300, 100, 100]);
    expect(hsbOf(51, 51, 51)).toEqual([0, 0, 20]);
  });
});
