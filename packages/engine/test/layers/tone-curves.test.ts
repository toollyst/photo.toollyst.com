import { describe, expect, it } from 'vitest';
import { areaGains, endShift, toneWidth } from '../../src/layers/tone/curves';
import { CURVE_SAMPLES } from '../../src/render/gpu/tables';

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
