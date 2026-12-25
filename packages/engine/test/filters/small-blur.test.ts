import { describe, expect, it } from 'vitest';
import {
  discreteGaussian,
  smallBlur,
  smallBlurReach,
} from '../../src/filters/small-blur';

/** How far the weights spread: the blur's own sigma, squared. */
const variance = (weights: number[]) =>
  weights.reduce((sum, w, n) => sum + 2 * w * n * n, 0);

describe('a blur of a pixel or less', () => {
  it('spreads as far as it says, at any size', () => {
    for (const sigma of [0.17, 0.34, 0.4, 0.5, 0.58, 0.7, 1, 1.5, 1.9]) {
      const spread = Math.sqrt(variance(discreteGaussian(sigma)));
      expect(spread / sigma).toBeGreaterThan(0.97);
      expect(spread / sigma).toBeLessThan(1.01);
    }
  });

  it('adds up to 1, and is nothing at 0', () => {
    for (const sigma of [0.3, 1, 1.9]) {
      const [own, ...sides] = discreteGaussian(sigma);
      expect(own + 2 * sides.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    }
    expect(discreteGaussian(0)).toEqual([1]);
  });

  it('blurs across and down alike, its edges going on past the picture', () => {
    const size = 9;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let i = 0; i < data.length; i += 4) data.set([0, 100, 200], i);
    data[(4 * size + 4) * 4] = 255;
    const soft = smallBlur(data, size, size, 1);
    const red = (x: number, y: number) => soft[(y * size + x) * 3];
    const [own, next] = discreteGaussian(1);
    expect(red(4, 4)).toBeCloseTo(255 * own * own, 3);
    expect(red(5, 4)).toBeCloseTo(255 * own * next, 3);
    expect(red(4, 5)).toBeCloseTo(red(5, 4), 5);
    // An even color stays, to the very edge.
    expect(soft[1]).toBeCloseTo(100, 3);
    expect(soft.at(-1)).toBeCloseTo(200, 3);
    expect(smallBlurReach(1)).toBe(4);
  });
});
