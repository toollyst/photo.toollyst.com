import { describe, expect, it } from 'vitest';

import {
  curveFunction,
  curveTable,
  LINEAR_POINTS,
  parametricTable,
} from '../../../src/core/color/curve';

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

describe('a free curve', () => {
  const points = [0, 0, 0.25, 0.1, 0.5, 0.75, 0.8, 0.7, 1, 1];
  const at = curveFunction(points, true);

  it('passes through every point, as straight as a ruler at both ends', () => {
    for (let i = 0; i < points.length; i += 2) {
      expect(at(points[i])).toBeCloseTo(points[i + 1], 10);
    }
    const bend = (x: number, h = 1e-4) =>
      (at(x - h) - 2 * at(x) + at(x + h)) / h ** 2;
    expect(Math.abs(bend(0.0002))).toBeLessThan(0.1);
    expect(Math.abs(bend(0.9998))).toBeLessThan(0.1);
    // Its bend is the same on both sides of a point.
    for (const x of [0.25, 0.5, 0.8]) {
      expect(bend(x - 2e-4)).toBeCloseTo(bend(x + 2e-4), 0);
    }
  });

  it('swings past the points where it must, but not past black and white', () => {
    let most = 0;
    for (let x = 0.5; x < 0.8; x += 0.01) most = Math.max(most, at(x));
    expect(most).toBeGreaterThan(0.77);
    const steep = curveFunction([0, 0, 0.45, 0, 0.55, 1, 1, 1], true);
    for (let x = 0; x <= 1; x += 0.01) {
      expect(steep(x)).toBeGreaterThanOrEqual(0);
      expect(steep(x)).toBeLessThanOrEqual(1);
    }
  });

  it('is level outside its points, and a straight line through two', () => {
    const line = curveFunction([0.2, 0.3, 0.8, 0.6], true);
    expect([line(0), line(1)]).toEqual([0.3, 0.6]);
    expect(line(0.5)).toBeCloseTo(0.45, 12);
  });
});

describe('curveTable', () => {
  it('is the identity for the linear curve', () => {
    const table = curveTable(LINEAR_POINTS);
    for (let v = 0; v < 256; v++) expect(table[v]).toBe(v);
  });
});

describe('parametricTable', () => {
  const flat = {
    shadows: 0,
    darks: 0,
    lights: 0,
    highlights: 0,
    splits: [25, 50, 75] as const,
  };

  it('leaves tones alone at zero', () => {
    const table = parametricTable(flat);
    for (let v = 0; v < 256; v++) expect(table[v]).toBe(v);
  });

  it('moves its own range, keeps the ends and stays in order', () => {
    const table = parametricTable({ ...flat, shadows: 100, highlights: -100 });
    expect(table[0]).toBe(0);
    expect(table[255]).toBe(255);
    expect(table[30]).toBeGreaterThan(40);
    expect(table[225]).toBeLessThan(215);
    // The middle is about where it was.
    expect(Math.abs(table[128] - 128)).toBeLessThanOrEqual(4);
    for (let v = 1; v < 256; v++)
      expect(table[v]).toBeGreaterThanOrEqual(table[v - 1]);
  });
});
