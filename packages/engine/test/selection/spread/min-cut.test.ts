import { describe, expect, it } from 'vitest';

import { minCut } from '../../../src/selection/spread/min-cut';

/** Numbers that look random and are the same each time. */
function numbers(seed: number) {
  let at = seed;
  return () => {
    at = (Math.imul(at, 1103515245) + 12345) & 0x7fffffff;
    return at / 0x7fffffff;
  };
}

type Links = { a: Int32Array; b: Int32Array; cost: Int32Array };

/** What a way to part them costs. */
function costOf(on: ArrayLike<number>, lean: Int32Array, links: Links) {
  let sum = 0;
  for (let i = 0; i < lean.length; i++) {
    if (on[i] && lean[i] < 0) sum -= lean[i];
    if (!on[i] && lean[i] > 0) sum += lean[i];
  }
  for (let i = 0; i < links.a.length; i++) {
    if (!on[links.a[i]] !== !on[links.b[i]]) sum += links.cost[i];
  }
  return sum;
}

describe('the cheapest cut', () => {
  it('is no dearer than any other way to part them', () => {
    const next = numbers(7);
    for (let round = 0; round < 200; round++) {
      const count = 2 + Math.floor(next() * 9);
      const lean = Int32Array.from({ length: count }, () =>
        Math.round((next() - 0.5) * 40),
      );
      const pairs: [number, number, number][] = [];
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          if (next() < 0.45) pairs.push([i, j, Math.floor(next() * 25)]);
        }
      }
      const links = {
        a: Int32Array.from(pairs, ([a]) => a),
        b: Int32Array.from(pairs, ([, b]) => b),
        cost: Int32Array.from(pairs, ([, , cost]) => cost),
      };
      let least = Number.POSITIVE_INFINITY;
      for (let way = 0; way < 1 << count; way++) {
        const on = Array.from({ length: count }, (_, i) => (way >> i) & 1);
        least = Math.min(least, costOf(on, lean, links));
      }
      expect(costOf(minCut(count, lean, links), lean, links)).toBe(least);
    }
  });

  it('parts a wide grid in little time, along what costs least', () => {
    const side = 100;
    const lean = new Int32Array(side * side);
    lean[side * 50 + 20] = 1 << 28;
    lean[side * 50 + 80] = -(1 << 28);
    const pairs: [number, number, number][] = [];
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const p = y * side + x;
        if (x + 1 < side) pairs.push([p, p + 1, x === 61 ? 1 : 300]);
        if (y + 1 < side) pairs.push([p, p + side, 300]);
      }
    }
    const on = minCut(side * side, lean, {
      a: Int32Array.from(pairs, ([a]) => a),
      b: Int32Array.from(pairs, ([, b]) => b),
      cost: Int32Array.from(pairs, ([, , cost]) => cost),
    });
    for (let p = 0; p < on.length; p++) expect(on[p]).toBe(+(p % side <= 61));
  });
});
