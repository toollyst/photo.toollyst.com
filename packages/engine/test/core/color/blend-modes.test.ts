import { describe, expect, it } from 'vitest';

import {
  BLEND_MODES,
  blendColors,
  CANVAS_BLEND_MODES,
  dissolveSeed,
  dissolveShare,
  FLOAT_BLENDS,
  isCanvasBlend,
  type Rgb,
} from '../../../src/core/color/blend-modes';

/*
 * The blend modes on floats past 0–1 (RT-121; the user's decision,
 * 2026-10-23). The modes Photoshop runs at 32 bits run on the values as
 * they are: Normal, Multiply, Darken, Lighten, Difference, Linear Dodge
 * (Add), Subtract, Divide, Darker Color, Lighter Color, Hue, Saturation,
 * Color, Luminosity; the non-separable ones never turn a color's order
 * round, nothing above 1 is clipped, only the clip toward 0 applies.
 * Every other mode mixes its inputs as they are in 0–1, as Photoshop's 16
 * bits do. Measured against references written from that rule alone.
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
  'linear-dodge': (b, s) => b.map((v, c) => v + s[c]),
  subtract: (b, s) => b.map((v, c) => v - s[c]),
  // Black (or below) divides as the darkest 8-bit level above it.
  divide: (b, s) => b.map((v, c) => v / (s[c] > 1 / 255 ? s[c] : 1 / 255)),
  // By luminosity, as Photoshop's pictures are (not the total its help tells of); a tie keeps the base.
  'darker-color': (b, s) => (lum(s) < lum(b) ? [...s] : [...b]),
  'lighter-color': (b, s) => (lum(s) > lum(b) ? [...s] : [...b]),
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
  dissolve: (_b, s) => s,
  'linear-burn': (b, s) => Math.max(0, b + s - 1),
  'vivid-light': (b, s) => {
    if (s === 0 || s === 1) return s;
    if (s <= 0.5) {
      if (b >= 1) return 1;
      return Math.max(0, 1 - (1 - b) / (2 * s));
    }
    if (b === 0) return 0;
    return Math.min(1, b / (2 * (1 - s)));
  },
  'linear-light': (b, s) => clamp(b + 2 * s - 1),
  'pin-light': (b, s) =>
    s < 0.5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1),
  'hard-mix': (b, s) => (b > 0 && b + s >= 1 ? 1 : 0),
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

/** The mode's mix of two grays, `b` under `s`: one channel. */
const gray = (mode: string, b: number, s: number) =>
  blendColors(mode, [b, b, b], [s, s, s])[0];

describe('Photoshop’s other eleven modes (RT-135)', () => {
  it('has all 27, the canvas’s 16 among them', () => {
    expect(BLEND_MODES).toHaveLength(27);
    expect(CANVAS_BLEND_MODES).toHaveLength(16);
    const others = BLEND_MODES.filter(({ value }) => !isCanvasBlend(value));
    expect(others.map(({ value }) => value)).toEqual([
      'dissolve',
      'linear-burn',
      'darker-color',
      'linear-dodge',
      'lighter-color',
      'vivid-light',
      'linear-light',
      'pin-light',
      'hard-mix',
      'subtract',
      'divide',
    ]);
  });

  it('works each out in 0–1', () => {
    const cases: [string, number, number, number][] = [
      ['linear-burn', 0.6, 0.7, 0.3],
      ['linear-burn', 0.2, 0.3, 0],
      ['linear-dodge', 0.3, 0.4, 0.7],
      ['subtract', 0.6, 0.2, 0.4],
      ['divide', 0.25, 0.5, 0.5],
      ['divide', 0.2, 0.8, 0.25],
      ['vivid-light', 0.5, 0.25, 0],
      ['vivid-light', 0.8, 0.4, 0.75],
      ['vivid-light', 0.5, 0.75, 1],
      ['vivid-light', 0.3, 0.6, 0.375],
      ['vivid-light', 0.4, 0.5, 0.4],
      ['linear-light', 0.5, 0.6, 0.7],
      ['linear-light', 0.2, 0.3, 0],
      ['linear-light', 0.9, 0.8, 1],
      ['pin-light', 0.6, 0.2, 0.4],
      ['pin-light', 0.3, 0.8, 0.6],
      ['pin-light', 0.5, 0.5, 0.5],
      ['hard-mix', 0.4, 0.6, 1],
      ['hard-mix', 0.4, 0.59, 0],
      ['dissolve', 0.2, 0.7, 0.7],
    ];
    for (const [mode, b, s, want] of cases) {
      expect(gray(mode, b, s), `${mode} ${b} ${s}`).toBeCloseTo(want, 12);
    }
  });

  it('keeps Add, Subtract and Divide past 0–1, the rest mix in 0–1', () => {
    const cases: [string, number, number, number][] = [
      ['linear-dodge', 0.6, 0.7, 1.3],
      ['linear-dodge', 2, 0.5, 2.5],
      ['linear-dodge', -0.2, 0.1, -0.1],
      ['subtract', 0.2, 0.6, -0.4],
      ['subtract', 2, 0.5, 1.5],
      ['divide', 3, 1.5, 2],
      ['divide', 0.5, 2, 0.25],
      ['divide', 0.9, 0.3, 3],
      ['linear-burn', 1.5, 0.7, 0.7],
      ['linear-burn', 0.8, -0.5, 0],
      ['vivid-light', 1.5, 0.6, 1],
      ['linear-light', 1.4, 0.3, 0.6],
      ['pin-light', 2, 0.9, 1],
      ['hard-mix', -0.3, 1.2, 0],
      ['hard-mix', 1.3, -0.2, 1],
      ['hard-mix', 0.5, -0.4, 0],
      ['dissolve', 0.2, 1.7, 1],
      ['dissolve', 0.2, -0.2, 0],
    ];
    for (const [mode, b, s, want] of cases) {
      expect(gray(mode, b, s), `${mode} ${b} ${s}`).toBeCloseTo(want, 12);
    }
  });

  it('divides by black as by the darkest level above it: finite, black stays black', () => {
    // Photoshop turns any base white over black, black too, and the step
    // from a divisor a hair above black to black itself is a jump; here
    // the result runs on from the darkest 8-bit level, never infinite,
    // never NaN, and a black base stays black.
    expect(gray('divide', 0.5, 0)).toBeCloseTo(127.5, 9);
    expect(gray('divide', 0.5, 1 / 255)).toBeCloseTo(127.5, 9);
    expect(gray('divide', 0.5, 0.5 / 255)).toBeCloseTo(127.5, 9);
    expect(gray('divide', 0, 0)).toBe(0);
    expect(gray('divide', 0, 0.4)).toBe(0);
    // Below black divides as black: the color never turns round.
    expect(gray('divide', 0.5, -0.3)).toBeCloseTo(127.5, 9);
    expect(gray('divide', -0.1, 0)).toBeCloseTo(-25.5, 9);
    for (const b of [-1, 0, 0.3, 1, 5]) {
      for (const s of [-1, 0, 1e-9, 0.002, 1]) {
        expect(Number.isFinite(gray('divide', b, s)), `${b} / ${s}`).toBe(true);
      }
    }
  });

  it('takes the darker or lighter whole color by its luminosity, past 0–1 as it is', () => {
    const b: Rgb = [0.2, 0.5, 0.9];
    const s: Rgb = [0.6, 0.6, 0.3];
    // Its channels add up to less, and it is brighter.
    expect(blendColors('darker-color', b, s)).toEqual(b);
    expect(blendColors('lighter-color', b, s)).toEqual(s);
    const bright: Rgb = [2, 0, 0];
    const pale: Rgb = [0.9, 0.9, 0.9];
    expect(blendColors('darker-color', bright, pale)).toEqual(bright);
    expect(
      blendColors('lighter-color', [-0.4, 0.1, 0.1], [-0.5, 0, 0]),
    ).toEqual([-0.4, 0.1, 0.1]);
    // Equal ones keep the base, also where floats round them apart.
    const even: Rgb = [0.3, 0.3, 0.4];
    const level = (v: number) => Math.fround(v / 255);
    expect(blendColors('darker-color', even, [0.41, 0.3, 0.1])).toEqual(even);
    expect(blendColors('lighter-color', even, [0.41, 0.3, 0.1])).toEqual(even);
    const under: Rgb = [level(90), level(60), level(1)];
    const over: Rgb = [level(31), level(90), level(1)];
    expect(blendColors('darker-color', under, over)).toEqual(under);
    expect(blendColors('lighter-color', under, over)).toEqual(under);
  });

  it('mixes pure colors as Photoshop’s own pictures have them', () => {
    // Read off files Photoshop wrote: one color at half opacity over another.
    const blue: Rgb = [0, 0, 1];
    const green: Rgb = [0, 1, 0];
    const red: Rgb = [1, 0, 0];
    for (const [mode, b, s, want] of [
      ['vivid-light', blue, green, green],
      ['vivid-light', green, red, red],
      ['hard-mix', blue, green, blue],
      ['hard-mix', green, red, green],
      ['darker-color', blue, green, blue],
      ['darker-color', green, red, red],
      ['lighter-color', blue, green, green],
      ['lighter-color', blue, red, red],
      ['lighter-color', green, red, green],
    ] as const) {
      expect(blendColors(mode, b, s), `${mode} ${b} ${s}`).toEqual(want);
    }
  });

  it('counts levels that add up to 255 as Hard Mix’s 1, as floats hold them', () => {
    for (let b = 1; b <= 255; b++) {
      const s = 255 - b;
      expect(gray('hard-mix', Math.fround(b / 255), Math.fround(s / 255))).toBe(
        1,
      );
      if (s > 0) {
        expect(
          gray('hard-mix', Math.fround(b / 255), Math.fround((s - 1) / 255)),
        ).toBe(0);
      }
    }
  });
});

describe('Dissolve', () => {
  const seed = dissolveSeed('step-1');

  it('shows a pixel whole or not at all at full size, as likely as it covers', () => {
    let shown = 0;
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 200; x++) {
        const share = dissolveShare(x, y, 1, seed, 0.3);
        expect([0, 1]).toContain(share);
        shown += share;
      }
    }
    expect(shown / 40000).toBeCloseTo(0.3, 1.5);
    expect(dissolveShare(3, 4, 1, seed, 0)).toBe(0);
    expect(dissolveShare(3, 4, 1, seed, 1)).toBe(1);
  });

  it('keeps one pattern at every size: a preview pixel is the share of the full-size pixels under it', () => {
    for (const per of [2, 3]) {
      for (let y = 0; y < 20; y++) {
        for (let x = 0; x < 20; x++) {
          let full = 0;
          for (let dy = 0; dy < per; dy++) {
            for (let dx = 0; dx < per; dx++) {
              full += dissolveShare(x * per + dx, y * per + dy, 1, seed, 0.45);
            }
          }
          expect(dissolveShare(x, y, per, seed, 0.45)).toBeCloseTo(
            full / per ** 2,
            12,
          );
        }
      }
    }
  });

  it('samples a small preview’s many full-size pixels evenly, a share between 0 and 1', () => {
    let sum = 0;
    for (let x = 0; x < 50; x++) {
      const share = dissolveShare(x, 7, 40, seed, 0.6);
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThanOrEqual(1);
      sum += share;
    }
    expect(sum / 50).toBeCloseTo(0.6, 1);
  });

  it('has a seed of its own for each layer, the same every time', () => {
    expect(dissolveSeed('step-1')).toBe(seed);
    expect(dissolveSeed('step-2')).not.toBe(seed);
    const pattern = (s: number) =>
      Array.from({ length: 64 }, (_, i) => dissolveShare(i, 0, 1, s, 0.5));
    expect(pattern(seed)).toEqual(pattern(dissolveSeed('step-1')));
    expect(pattern(seed)).not.toEqual(pattern(dissolveSeed('step-2')));
  });
});
