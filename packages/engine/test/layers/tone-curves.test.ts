import { describe, expect, it } from 'vitest';
import {
  areaGains,
  endShift,
  endsColor,
  lumaOf,
  toneWidth,
} from '../../src/layers/tone/curves';
import { CURVE_SAMPLES } from '../../src/render/gpu/tables';
import { COLORS, flipped } from '../adjust/past-white';

/*
 * Shadows/Highlights' curves, as the 8-bit table (one gain a level) and as
 * the GPU's finer curve: the same function, the finer one only as smooth
 * as its samples allow.
 */

describe('the tone curves', () => {
  const settings = [
    [0.6, 0.4, 0.6, 0.6],
    [-0.8, 0, 0.3, 0.6],
    [1, -1, 0.2, 1],
    [0, 0.7, 0.6, 0.2],
  ] as const;

  it('give the GPU every 8-bit level’s gain, and between them a rising curve', () => {
    const step = (CURVE_SAMPLES - 1) / 255;
    for (const [shadows, highlights, sw, hw] of settings) {
      const levels = areaGains(shadows, highlights, sw, hw);
      const fine = areaGains(shadows, highlights, sw, hw, CURVE_SAMPLES);
      expect(levels).toHaveLength(256);
      for (let v = 0; v < 256; v++) {
        // The finer running floor can only lift a level a hair.
        expect(fine[v * step]).toBeGreaterThanOrEqual(levels[v] - 1e-6);
        expect(fine[v * step] - levels[v]).toBeLessThan(2e-3);
      }
      // Brightness out never falls as brightness in rises.
      let before = 0;
      for (let i = 1; i < CURVE_SAMPLES; i++) {
        const b = Math.max(i / (CURVE_SAMPLES - 1), 0.02);
        const out = fine[i] * b;
        expect(out).toBeGreaterThan(before);
        before = out;
      }
    }
  });

  it('leave a neutral picture alone, past the darkest few levels', () => {
    // Below 0.02 every level is judged as 0.02, so the rising floor lifts
    // the first few; a neutral layer is never computed.
    const gains = areaGains(0, 0);
    for (let v = 8; v < 256; v++) expect(gains[v]).toBeCloseTo(1, 6);
    expect(endShift(0, 0, 0.4)).toBe(0);
  });

  it('move whites at the top and blacks at the bottom', () => {
    expect(endShift(1, 0, 1)).toBeCloseTo(0.3);
    expect(endShift(1, 0, 0)).toBe(0);
    expect(endShift(0, -1, 0)).toBeCloseTo(-0.3);
    expect(endShift(0, -1, 1)).toBeCloseTo(0);
    expect(toneWidth(50)).toBeCloseTo(0.6);
  });
});

describe('whites and blacks in floats', () => {
  /** Dark colors, where Blacks pulls hardest, and colors past 0–1. */
  const DARK: number[][] = [];
  for (let r = 0; r <= 0.2; r += 0.01)
    for (let g = 0; g <= 0.2; g += 0.025)
      for (let b = 0; b <= 0.2; b += 0.025) DARK.push([r, g, b]);
  const colors = [...DARK, ...COLORS];

  /** Whites and blacks as they were: a dark color's scale went below 0. */
  function before(rgb: number[], whites: number, blacks: number) {
    const l = lumaOf(rgb[0], rgb[1], rgb[2]);
    const shift = endShift(whites, blacks, Math.min(1, Math.max(0, l)));
    const scaled = l > 0 ? Math.min(1, (l * 255) / 64) : 0;
    const gain = scaled ? (l + shift) / l : 1;
    return rgb.map((c) => scaled * c * gain + (1 - scaled) * (c + shift));
  }
  /** How much of a channel's distance from the luma the old math kept. */
  const keptBefore = (l: number, shift: number) => {
    const scaled = l > 0 ? Math.min(1, (l * 255) / 64) : 0;
    return 1 + (scaled ? (scaled * shift) / l : 0);
  };

  it('never turn a color toward its complement, even at Blacks −100', () => {
    for (const blacks of [-1, -0.9, -0.5]) {
      for (const rgb of colors) {
        const out = endsColor(rgb, 0, blacks);
        expect(out.every(Number.isFinite)).toBe(true);
        expect(flipped(rgb, out)).toBe(false);
        // Each pair of channels keeps its order (or meets): no hue flips.
        for (const [a, b] of [
          [0, 1],
          [1, 2],
          [0, 2],
        ]) {
          expect(
            (out[a] - out[b]) * Math.sign(rgb[a] - rgb[b]),
          ).toBeGreaterThanOrEqual(-1e-12);
        }
      }
    }
  });

  it('move the luma by the shift, and change nothing else where it was already right', () => {
    for (const [whites, blacks] of [
      [0, -1],
      [0, -0.6],
      [0.8, 0],
      [-1, 1],
      [0.5, -0.4],
    ]) {
      for (const rgb of colors) {
        const out = endsColor(rgb, whites, blacks);
        const l = lumaOf(rgb[0], rgb[1], rgb[2]);
        const shift = endShift(whites, blacks, Math.min(1, Math.max(0, l)));
        if (l > 0 && keptBefore(l, shift) >= 0) {
          const old = before(rgb, whites, blacks);
          for (let c = 0; c < 3; c++) expect(out[c]).toBeCloseTo(old[c], 12);
        }
        expect(lumaOf(out[0], out[1], out[2])).toBeCloseTo(l + shift, 12);
      }
    }
  });

  it('change a color past sRGB smoothly as its luma crosses black', () => {
    // Luma ±1e-9 round 0, a channel far from it: the two sides were apart
    // by the whole of the scale the dark colors get.
    const at = (l: number) => [0.6 + l, -0.1785 + l, -0.0841 + l];
    const zero = lumaOf(...(at(0) as [number, number, number]));
    for (const [whites, blacks] of [
      [0, -0.4],
      [0, -1],
      [0.6, 0.5],
    ]) {
      const below = endsColor(at(-zero - 1e-9), whites, blacks);
      const above = endsColor(at(-zero + 1e-9), whites, blacks);
      for (let c = 0; c < 3; c++) expect(above[c]).toBeCloseTo(below[c], 6);
    }
  });

  it('leave the darkest colors gray at Blacks −100, their luma pulled down', () => {
    const [r, g, b] = endsColor([0.06, 0.02, 0.01], 0, -1);
    expect(r).toBeCloseTo(g, 12);
    expect(g).toBeCloseTo(b, 12);
    // Lifted again later, they come back as a gray, not cyan.
    const [r2, g2, b2] = endsColor([0.04, 0.03, 0.02], 0, -0.95);
    expect(r2).toBeGreaterThanOrEqual(g2 - 1e-12);
    expect(g2).toBeGreaterThanOrEqual(b2 - 1e-12);
  });
});
