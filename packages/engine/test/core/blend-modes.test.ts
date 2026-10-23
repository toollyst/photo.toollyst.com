import { describe, expect, it } from 'vitest';

import {
  BLEND_MODES,
  blendColors,
  FLOAT_BLENDS,
  type Rgb,
} from '../../src/core/blend-modes';

/*
 * The blend modes on floats past 0–1 (RT-121; the user's decision,
 * 2026-10-23). The modes Photoshop runs at 32 bits run on the values as
 * they are: Normal, Multiply, Darken, Lighten, Difference, Hue,
 * Saturation, Color, Luminosity; the non-separable four never turn a
 * color's order round, nothing above 1 is clipped, only the clip toward 0
 * applies. Every other mode mixes its inputs as they are in 0–1, as
 * Photoshop's 16 bits do. Measured against references written from that
 * rule alone.
 */

const lum = (c: readonly number[]) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The clip toward 0, keeping the hue's order: nothing else. */
function clipBelow(c: readonly number[]) {
  const l = lum(c);
  const n = Math.min(...c);
  if (n >= 0) return [...c];
  const k = l > 0 ? l / (l - n) : 0;
  return c.map((v) => l + (v - l) * k);
}
const setLum = (c: readonly number[], l: number) =>
  clipBelow(c.map((v) => v + l - lum(c)));
const sat = (c: readonly number[]) => Math.max(...c) - Math.min(...c);
function setSat(c: readonly number[], s: number) {
  const n = Math.min(...c);
  const x = Math.max(...c);
  return x <= n ? [0, 0, 0] : c.map((v) => ((v - n) * s) / (x - n));
}
const hardLight = (b: number, s: number) =>
  s <= 0.5 ? b * 2 * s : b + (2 * s - 1) - b * (2 * s - 1);

const FLOAT: Record<string, (b: Rgb, s: Rgb) => number[]> = {
  'source-over': (_b, s) => [...s],
  multiply: (b, s) => b.map((v, c) => v * s[c]),
  darken: (b, s) => b.map((v, c) => Math.min(v, s[c])),
  lighten: (b, s) => b.map((v, c) => Math.max(v, s[c])),
  difference: (b, s) => b.map((v, c) => Math.abs(v - s[c])),
  hue: (b, s) => setLum(setSat(s, sat(b)), lum(b)),
  saturation: (b, s) => setLum(setSat(b, sat(s)), lum(b)),
  color: (b, s) => setLum(s, lum(b)),
  luminosity: (b, s) => setLum(b, lum(s)),
};

/** The other modes' formulas, for inputs in 0–1. */
const IN_RANGE: Record<string, (b: number, s: number) => number> = {
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => hardLight(s, b),
  'color-dodge': (b, s) =>
    b === 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s)),
  'color-burn': (b, s) =>
    b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s),
  'hard-light': hardLight,
  'soft-light': (b, s) => {
    if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
    const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
    return b + (2 * s - 1) * (d - b);
  },
  exclusion: (b, s) => b + s - 2 * b * s,
};

/** What the rule gives. */
function meant(mode: string, b: Rgb, s: Rgb): number[] {
  const float = FLOAT[mode];
  if (float) return float(b, s);
  const f = IN_RANGE[mode];
  return b.map((v, c) => f(clamp(v), clamp(s[c])));
}

const COLORS: Rgb[] = [
  [2, 1.5, 1.2],
  [1.8, 0.4, 3.1],
  [-0.2, 0.5, 1.3],
  [0.25, 0.6, 0.9],
  [4, 4, 4],
  [-0.1, -0.3, 0.2],
];

describe('blend modes past 0–1', () => {
  it('names the modes Photoshop runs at 32 bits', () => {
    expect([...FLOAT_BLENDS].sort()).toEqual(Object.keys(FLOAT).sort());
    // Every other mode has its 0–1 formula here.
    for (const { value } of BLEND_MODES) {
      expect(FLOAT[value] ?? IN_RANGE[value], value).toBeDefined();
    }
  });

  it('works every mode out by the rule, with values above 1 and below 0', () => {
    for (const { value: mode } of BLEND_MODES) {
      for (const b of COLORS) {
        for (const s of COLORS) {
          const got = blendColors(mode, b, s);
          const want = meant(mode, b, s);
          for (let c = 0; c < 3; c++) {
            expect(got[c], `${mode} ${b} ${s}`).toBeCloseTo(want[c], 9);
          }
        }
      }
    }
  });

  it('never turns a bright color round: red stays the largest', () => {
    const bright: Rgb = [2, 1.5, 1.2];
    const gray: Rgb = [lum(bright), lum(bright), lum(bright)];
    for (const [mode, b, s] of [
      ['luminosity', bright, gray],
      ['color', gray, bright],
      ['hue', [1.2, 1.5, 1.3], bright],
      ['saturation', bright, bright],
    ] as const) {
      const [r, g, bl] = blendColors(mode, b, s);
      expect(r, mode).toBeGreaterThan(g);
      expect(g, mode).toBeGreaterThan(bl);
    }
    expect(blendColors('luminosity', bright, gray)).toEqual(
      bright.map((v) => expect.closeTo(v, 9)),
    );
  });
});
