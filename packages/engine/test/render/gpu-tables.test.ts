import { describe, expect, it } from 'vitest';
import {
  curveFunction,
  curveTable,
  parametricSamples,
  parametricTable,
} from '../../src/core/color/curve';
import {
  CURVE_SAMPLES,
  joinCurves,
  sampleCurve,
} from '../../src/render/gpu/tables';

/*
 * The GPU engine's curves are the 8-bit tables' functions, sampled as
 * floats: every 8-bit level is a sample, equal to the table before it is
 * rounded.
 */

const PARAMETRIC = {
  shadows: 40,
  darks: -30,
  lights: 25,
  highlights: -20,
  splits: [30, 55, 80] as const,
};

describe('the GPU curves', () => {
  it('sample every 8-bit level', () => {
    expect((CURVE_SAMPLES - 1) % 255).toBe(0);
  });

  it('give the point curve the 8-bit table rounds', () => {
    const points = [0, 0.1, 0.3, 0.2, 0.7, 0.85, 1, 0.95];
    const samples = sampleCurve(curveFunction(points));
    const table = curveTable(points);
    const step = (CURVE_SAMPLES - 1) / 255;
    for (let v = 0; v < 256; v++) {
      expect(samples[v * step]).toBeCloseTo(curveFunction(points)(v / 255), 6);
      expect(Math.abs(samples[v * step] * 255 - table[v])).toBeLessThanOrEqual(
        0.5 + 1e-4,
      );
    }
  });

  it('give the parametric curve the 8-bit table rounds', () => {
    const fine = parametricSamples(PARAMETRIC, CURVE_SAMPLES);
    const levels = parametricSamples(PARAMETRIC, 256);
    const table = parametricTable(PARAMETRIC);
    const step = (CURVE_SAMPLES - 1) / 255;
    for (let v = 0; v < 256; v++) {
      expect(fine[v * step]).toBeCloseTo(levels[v], 9);
      expect(table[v]).toBe(Math.round(levels[v] * 255));
    }
  });

  it('never let the parametric curve fall back', () => {
    const steep = { ...PARAMETRIC, highlights: -100, lights: 100 };
    const fine = parametricSamples(steep, CURVE_SAMPLES);
    for (let i = 1; i < fine.length; i++) {
      expect(fine[i]).toBeGreaterThanOrEqual(fine[i - 1]);
    }
  });

  it('join curves one after another', () => {
    const a = Float32Array.of(1, 2);
    const b = Float32Array.of(3, 4, 5);
    const { table, starts } = joinCurves([a, b]);
    expect([...table]).toEqual([1, 2, 3, 4, 5]);
    expect(starts).toEqual([0, 2]);
  });
});
