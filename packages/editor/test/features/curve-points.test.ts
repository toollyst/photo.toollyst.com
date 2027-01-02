import {
  curveFunction,
  curveTable,
  LINEAR_CURVE,
  MAX_CURVE_POINTS,
  MIN_CURVE_GAP,
  normalizeCurve,
  parametricTable,
} from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  pointAt,
  tablesBefore,
  withPointAt,
  withPointMoved,
} from '../../src/features/step-form/lib/curve-points';

const LINE = [0, 0, 1, 1];
const S = [0, 0, 0.25, 0.15, 0.75, 0.88, 1, 1];

describe('the point a press takes', () => {
  test('is a new one on the curve, which bends nothing yet', () => {
    const { points, index } = withPointAt(S, 0.5);
    expect(index).toBe(2);
    expect(points[4]).toBe(0.5);
    expect(points[5]).toBeCloseTo(curveFunction(S)(0.5));
    expect(normalizeCurve(points)).toHaveLength(10);
  });

  test('is the one there already within five levels, never a second beside it', () => {
    expect(pointAt(S, 0.25 + 4 / 255)).toBe(1);
    expect(pointAt(S, 0.25 - 4 / 255)).toBe(1);
    expect(pointAt(S, 0.25 + 6 / 255)).toBeNull();
    expect(withPointAt(S, 0.26)).toEqual({ points: S, index: 1 });
  });

  test('is an end at almost black or white, and for all past an end that was moved in', () => {
    expect(pointAt(LINE, 0.01)).toBe(0);
    expect(pointAt(LINE, 1)).toBe(1);
    expect(pointAt([0.2, 0, 0.8, 1], 0.1)).toBe(0);
    expect(pointAt([0.2, 0, 0.8, 1], 0.95)).toBe(1);
  });

  test('is the nearest once the curve has as many as it takes', () => {
    const last = MAX_CURVE_POINTS - 1;
    const full = Array.from({ length: last + 1 }, (_, i) => [
      i / last,
      i / last,
    ]).flat();
    expect(pointAt(full, 7.4 / last)).toBe(7);
    expect(pointAt(full.slice(0, -2), 7.4 / last)).toBeNull();
  });
});

test('a point stops short of its neighbors, and at the edges', () => {
  expect(withPointMoved(S, 1, { x: 0.9, y: 2 }).slice(2, 4)).toEqual([
    0.75 - MIN_CURVE_GAP,
    1,
  ]);
  expect(withPointMoved(S, 0, { x: -1, y: -1 }).slice(0, 2)).toEqual([0, 0]);
});

test('what reaches a channel’s points has been through the ranges, and all of them through its own curve', () => {
  const parametric = parametricTable({
    shadows: 0,
    darks: 60,
    lights: -40,
    highlights: 0,
    splits: [25, 50, 75],
  });
  const curve = { ...LINEAR_CURVE, red: S };
  const one = tablesBefore(curve, 'red', parametric);
  expect(one.red[96]).toBe(parametric[96]);
  const all = tablesBefore(curve, 'rgb', parametric);
  expect(all.red[96]).toBe(curveTable(S)[parametric[96]]);
  expect(all.green[96]).toBe(parametric[96]);
});
