import { describe, expect, it } from 'vitest';

import { pinnedPoint, pinsOf, puppetField } from '../../src/filters/puppet';

const stroke = (points: number[]) => ({ erase: false, size: 1, points });

describe('puppet warp', () => {
  it('keeps pins as strokes: from and to, or one point that holds', () => {
    expect(pinsOf([stroke([0.1, 0.2, 0.3, 0.4]), stroke([0.5, 0.5])])).toEqual([
      { from: [0.1, 0.2], to: [0.3, 0.4] },
      { from: [0.5, 0.5], to: [0.5, 0.5] },
    ]);
  });

  it('takes each pin back to where it was, and the rest with it', () => {
    const p: [number, number][] = [
      [0, 0],
      [0, 1],
    ];
    const q: [number, number][] = [
      [0, 0],
      [1, 0],
    ];
    // Turned a quarter: the middle of the bar goes the same way.
    for (const mode of ['rigid', 'normal', 'distort'] as const) {
      const [x, y] = pinnedPoint([0, 1], p, q, mode);
      expect(x).toBeCloseTo(1, 6);
      expect(y).toBeCloseTo(0, 6);
    }
    const [x, y] = pinnedPoint([0, 0.5], p, q, 'rigid');
    expect(x).toBeCloseTo(0.5, 6);
    expect(y).toBeCloseTo(0, 6);
  });

  it('scales with normal, keeps size with rigid', () => {
    const p: [number, number][] = [
      [0, 0],
      [2, 0],
    ];
    const q: [number, number][] = [
      [0, 0],
      [1, 0],
    ];
    expect(pinnedPoint([1, 1], p, q, 'normal')[1]).toBeCloseTo(0.5, 6);
    expect(pinnedPoint([1, 1], p, q, 'rigid')[1]).toBeCloseTo(1, 6);
  });

  it('shears with distort', () => {
    const p: [number, number][] = [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ];
    const q: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    const [x, y] = pinnedPoint([0.25, 0.5], p, q, 'distort');
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(0.5, 6);
  });

  it('makes a field that reads from where the moved pin was', () => {
    expect(
      puppetField(pinsOf([stroke([0.5, 0.5])]), 200, 100, 'rigid'),
    ).toBeNull();
    const field = puppetField(
      pinsOf([
        stroke([0.5, 0.5, 0.6, 0.5]),
        stroke([0, 0]),
        stroke([1, 0]),
        stroke([0, 1]),
        stroke([1, 1]),
      ]),
      200,
      100,
      'normal',
    );
    if (!field) throw new Error('no field');
    const at = (x: number, y: number) =>
      Math.floor(y * field.height) * field.width + Math.floor(x * field.width);
    // At the pin's new place it reads 0.1 of the width back.
    expect(field.dx[at(0.6, 0.5)]).toBeCloseTo(-0.1 * field.width, 0);
    expect(Math.abs(field.dx[at(0.01, 0.01)])).toBeLessThan(2);
  });
});
