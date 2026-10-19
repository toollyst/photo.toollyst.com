import { describe, expect, it } from 'vitest';

import { hdrToning } from '../../src/adjust/hdr-toning';
import { equalize } from '../../src/adjust/tones';

const gray = (values: number[]) =>
  Uint8ClampedArray.from(values.flatMap((v) => [v, v, v, 255]));
const level = (data: Uint8ClampedArray, p: number) => data[p * 4];

describe('equalize', () => {
  it('spreads a narrow picture from black to white', () => {
    const values = Array.from({ length: 64 }, (_, k) => 100 + (k % 16));
    const data = gray(values);
    equalize(data, 1);
    const levels = values.map((_, p) => level(data, p));
    expect(Math.min(...levels)).toBe(0);
    expect(Math.max(...levels)).toBe(255);
    // In order: a darker level never ends up lighter.
    for (let k = 1; k < 16; k++)
      expect(level(data, k)).toBeGreaterThan(level(data, k - 1));
  });

  it('mixes by amount, leaves transparent pixels out and alpha alone', () => {
    const data = gray([100, 110, 120, 0]);
    data[15] = 0;
    const half = data.slice();
    equalize(half, 0.5);
    equalize(data, 1);
    expect(level(half, 0)).toBe(Math.round((100 + level(data, 0)) / 2));
    expect(level(data, 0)).toBe(0);
    expect(level(data, 2)).toBe(255);
    expect(data[15]).toBe(0);
  });
});

describe('hdrToning', () => {
  const NONE = {
    radius: 3,
    strength: 50,
    gamma: 1,
    exposure: 0,
    detail: 0,
    shadow: 0,
    highlight: 0,
  };
  const halves = () => {
    // Dark left, bright right, with a fine ripple on each.
    const width = 64;
    const height = 8;
    const values: number[] = [];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        values.push((x < 32 ? 40 : 200) + (x % 2 ? 6 : -6));
    return { data: gray(values), width, height };
  };

  it('changes nothing at its neutral values', () => {
    const { data, width, height } = halves();
    const before = data.slice();
    hdrToning(data, width, height, NONE);
    expect(data).toEqual(before);
  });

  it('flattens the light between areas and keeps their detail', () => {
    const { data, width, height } = halves();
    const before = data.slice();
    hdrToning(data, width, height, { ...NONE, gamma: 0.5, detail: 50 });
    const at = (d: Uint8ClampedArray, x: number) => level(d, 4 * width + x);
    // The two halves closer together.
    expect(at(data, 48) - at(data, 16)).toBeLessThan(
      at(before, 48) - at(before, 16),
    );
    // The ripple on the dark half stronger, not smoothed away.
    expect(Math.abs(at(data, 17) - at(data, 16))).toBeGreaterThan(
      Math.abs(at(before, 17) - at(before, 16)),
    );
  });

  it('keeps a color’s hue as it brightens it', () => {
    const data = Uint8ClampedArray.from([120, 60, 30, 255]);
    hdrToning(data, 1, 1, { ...NONE, exposure: 1 });
    expect(data[0]).toBeGreaterThan(120);
    // Scaled in linear light: red still the strongest, blue the weakest.
    expect(data[0]).toBeGreaterThan(data[1]);
    expect(data[1]).toBeGreaterThan(data[2]);
  });
});
