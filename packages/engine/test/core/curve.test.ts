import { describe, expect, it } from 'vitest';

import { curveFunction, curveTable, LINEAR_POINTS } from '../../src/core/curve';

describe('curveFunction', () => {
  it('passes through every point', () => {
    const points = [0, 0.1, 0.3, 0.2, 0.7, 0.9, 1, 1];
    const at = curveFunction(points);
    for (let i = 0; i < points.length; i += 2) {
      expect(at(points[i])).toBeCloseTo(points[i + 1], 10);
    }
  });

  it('never swings past the points between them', () => {
    // A steep step: a plain spline would overshoot above 1 and below 0.
    const at = curveFunction([0, 0, 0.45, 0, 0.55, 1, 1, 1]);
    for (let x = 0; x <= 1; x += 0.01) {
      const y = at(x);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });

  it('rises where the points rise', () => {
    const at = curveFunction([0, 0, 0.25, 0.6, 0.75, 0.7, 1, 1]);
    let last = -1;
    for (let x = 0; x <= 1; x += 0.01) {
      expect(at(x)).toBeGreaterThanOrEqual(last - 1e-12);
      last = at(x);
    }
  });

  it('stays level outside the first and last points', () => {
    const at = curveFunction([0.2, 0.3, 0.8, 0.6]);
    expect(at(0)).toBe(0.3);
    expect(at(1)).toBe(0.6);
  });
});

describe('curveTable', () => {
  it('is the identity for the linear curve', () => {
    const table = curveTable(LINEAR_POINTS);
    for (let v = 0; v < 256; v++) expect(table[v]).toBe(v);
  });
});
