import { describe, expect, it } from 'vitest';
import { sortingNetwork } from '../../src/layers/stack/merge-gpu';

/*
 * The network the GPU median of up to 32 shots sorts a pixel's colors by
 * (`networkMedian`): it sorts every input, so the middle values are those
 * a sort finds.
 */

const sortedBy = (pairs: [number, number][], values: number[]) => {
  const v = [...values];
  for (const [a, b] of pairs) {
    if (v[a] > v[b]) [v[a], v[b]] = [v[b], v[a]];
  }
  return v;
};

describe('the median’s sorting network', () => {
  it('sorts every sequence of noughts and ones up to 16 (so every sequence)', () => {
    for (let count = 1; count <= 16; count++) {
      const pairs = sortingNetwork(count);
      for (let bits = 0; bits < 2 ** count; bits++) {
        const values = Array.from({ length: count }, (_, k) => (bits >> k) & 1);
        const sorted = sortedBy(pairs, values);
        expect(sorted, `${count}: ${bits}`).toEqual(
          [...values].sort((a, b) => a - b),
        );
      }
    }
  });

  it('sorts up to 32, with ties', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % 9;
    };
    for (let count = 17; count <= 32; count++) {
      const pairs = sortingNetwork(count);
      for (let round = 0; round < 200; round++) {
        const values = Array.from({ length: count }, next);
        expect(sortedBy(pairs, values)).toEqual(
          [...values].sort((a, b) => a - b),
        );
      }
    }
  });
});
