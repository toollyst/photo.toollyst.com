import { describe, expect, it } from 'vitest';
import {
  colorVariations,
  HARMONY_RULES,
  harmonyColors,
  hueOfWheel,
  wheelOfHue,
} from '../../../src/core/color/color-harmony';
import { hsbOf, rgbOfHex } from '../../../src/core/color/color-space';

const hueOf = (hex: string) => hsbOf(...rgbOfHex(hex))[0];

describe('color harmonies', () => {
  it('turns on the painter’s wheel: red’s complement is green, not cyan', () => {
    expect(wheelOfHue(0)).toBe(0);
    expect(wheelOfHue(60)).toBe(120);
    expect(hueOfWheel(180)).toBe(120);
    for (const hue of [0, 15, 45, 90, 200, 280, 350]) {
      expect(hueOfWheel(wheelOfHue(hue))).toBeCloseTo(hue, 9);
    }
    const [, , base, complement] = harmonyColors('#ff0000', 'complementary');
    expect(base).toBe('#ff0000');
    expect(hueOf(complement)).toBeCloseTo(120, 0);
  });

  it('makes five colors for every rule, the base in the middle', () => {
    for (const rule of HARMONY_RULES) {
      const colors = harmonyColors('#3366cc', rule);
      expect(colors).toHaveLength(5);
      expect(colors[2]).toBe('#3366cc');
      for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('a triad is a third of the wheel apart each way; shades keep the hue', () => {
    const triad = harmonyColors('#ff0000', 'triad');
    // Red, yellow and blue on the painter's wheel.
    expect(hueOf(triad[1])).toBeCloseTo(60, 0);
    expect(hueOf(triad[3])).toBeCloseTo(240, 0);
    for (const shade of harmonyColors('#cc3333', 'shades')) {
      expect(hueOf(shade)).toBeCloseTo(0, 0);
    }
  });
});

describe('Color Guide variations', () => {
  it('runs each color from tints to shades, itself in the middle', () => {
    const [row] = colorVariations(['#808080'], 'tints-shades', 2, 1);
    expect(row).toEqual([
      '#ffffff',
      '#c0c0c0',
      '#808080',
      '#404040',
      '#000000',
    ]);
  });

  it('warms toward orange and cools toward blue; vivid to muted', () => {
    const [warm] = colorVariations(['#00ff00'], 'warm-cool', 1, 1);
    expect(hueOf(warm[0])).toBeCloseTo(30, 0);
    expect(hueOf(warm[2])).toBeCloseTo(240, 0);
    const [vivid] = colorVariations(['#996666'], 'vivid-muted', 1, 1);
    expect(hsbOf(...rgbOfHex(vivid[0]))[1]).toBeCloseTo(100, 0);
    expect(hsbOf(...rgbOfHex(vivid[2]))[1]).toBeCloseTo(0, 0);
  });
});
