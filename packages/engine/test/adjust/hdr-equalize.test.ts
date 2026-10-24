import { describe, expect, it } from 'vitest';

import { hdrToning } from '../../src/adjust/hdr-toning';
import { equalize, equalizedOf, equalizeLevels } from '../../src/adjust/tones';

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

describe('equalize in floats', () => {
  /** Counts of a picture of `levels` (each once per channel), light past white counted as white. */
  const countsOf = (values: number[]) => {
    const counts = new Float64Array(256);
    for (const v of values)
      counts[Math.round(Math.min(1, Math.max(0, v)) * 255)] += 3;
    return counts;
  };
  const PICTURES = [
    // No level near white: the table is flat at its top.
    Array.from({ length: 64 }, (_, k) => (100 + (k % 16)) / 255),
    // A third of it past white: the table's last step is steep.
    [
      ...Array.from({ length: 40 }, (_, k) => (60 + k) / 255),
      ...Array(20).fill(2.5),
    ],
    // Below black and past white both.
    [-0.4, -0.1, 0.05, 0.3, 0.31, 0.6, 0.9, 1.4, 3],
  ];
  const PAST = [-2, -0.5, -0.01, 1.001, 1.01, 1.2, 2, 4, 16];

  it('carries light past white and below black straight on, in order', () => {
    for (const values of PICTURES) {
      for (const amount of [1, 0.5]) {
        const levels = equalizeLevels(countsOf(values), amount);
        expect(levels).not.toBeNull();
        const at = (v: number) => equalizedOf(levels as Float64Array, v);
        // The ends stay put, and past them each value keeps its distance.
        expect(at(0)).toBeCloseTo(0, 12);
        expect(at(1)).toBeCloseTo(1, 12);
        for (const v of PAST) expect(at(v)).toBeCloseTo(v, 12);
        // Never falling, from below black to far past white.
        let before = -Infinity;
        for (let v = -1; v <= 3; v += 1 / 512) {
          expect(at(v)).toBeGreaterThanOrEqual(before - 1e-12);
          before = at(v);
        }
      }
    }
  });

  it('reads between the levels within 0–1, as the 8-bit table rounds them', () => {
    const levels = equalizeLevels(countsOf(PICTURES[0]), 1) as Float64Array;
    for (let v = 0; v < 256; v++) {
      expect(equalizedOf(levels, v / 255)).toBeCloseTo(levels[v] / 255, 12);
    }
    const half = equalizedOf(levels, 100.5 / 255);
    expect(half).toBeCloseTo((levels[100] + levels[101]) / 2 / 255, 12);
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
