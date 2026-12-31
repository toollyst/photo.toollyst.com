import { describe, expect, it } from 'vitest';
import { medianNetwork } from '../../src/render/gpu/math/median-network';

/*
 * The small windows' median by comparisons (`gpu/math/median-network.ts`): the
 * steps, run as the shader runs them, leave the middle one of the values
 * put in order, whatever their order and however many are the same.
 */

function run(values: readonly number[]) {
  const held: number[] = [];
  for (const step of medianNetwork(values.length)) {
    if ('load' in step) held[step.place] = values[step.load];
    else {
      const [a, b] = [held[step.low], held[step.high]];
      held[step.low] = Math.min(a, b);
      held[step.high] = Math.max(a, b);
    }
  }
  return held[1];
}

const middle = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[values.length >> 1];

describe('the median by comparisons', () => {
  it('is every order’s of nine values lit or not', () => {
    // A network that is right on every 0 and 1 is right on any values.
    for (let bits = 0; bits < 512; bits++) {
      const values = Array.from({ length: 9 }, (_, i) => (bits >> i) & 1);
      expect(run(values)).toBe(middle(values));
    }
  });

  it('is the middle one of 25 and 49, few of a kind and many', () => {
    let seed = 7;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    for (const count of [25, 49]) {
      for (let k = 0; k < 4000; k++) {
        const kinds = 1 + Math.floor(next() * 40);
        const values = Array.from({ length: count }, () =>
          Math.floor(next() * kinds),
        );
        expect(run(values)).toBe(middle(values));
      }
    }
  });

  it('takes each value once, and 132 comparisons for 25', () => {
    const steps = medianNetwork(25);
    const loads = steps.flatMap((step) => ('load' in step ? [step.load] : []));
    expect(loads).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(steps.length - loads.length).toBe(132);
  });
});
