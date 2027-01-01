import { describe, expect, it } from 'vitest';
import { keepBroadColor } from '../../../src/render/models/redraw/broad-color';
import { seededRandom } from '../../../src/render/random';

const W = 128;
const H = 96;
const COUNT = W * H;

const mean = (planes: ArrayLike<number>, c: number) => {
  let sum = 0;
  for (let p = 0; p < COUNT; p++) sum += planes[c * COUNT + p];
  return sum / COUNT;
};

describe('the broad color of what a model drew again', () => {
  it('is the picture’s own again, however each channel was moved', () => {
    const next = seededRandom(5);
    const clean = Float32Array.from(
      { length: COUNT * 3 },
      (_, i) => 0.2 + ((i % W) / W) * 0.3,
    );
    const seen = clean.map((v) => v + (next() - 0.5) * 0.1);
    // As the model gives it: without the noise, a little off in each channel.
    const drawn = clean.map(
      (v, i) => v + [0.012, 0.008, -0.01][Math.floor(i / COUNT)],
    );
    keepBroadColor(seen, drawn, W, H);
    for (const c of [0, 1, 2]) {
      expect(Math.abs(mean(drawn, c) - mean(seen, c))).toBeLessThan(0.0005);
    }
    // The noise stays out of it.
    const rough = (planes: ArrayLike<number>) => {
      let sum = 0;
      for (let p = 1; p < COUNT; p++)
        sum += Math.abs(planes[p] - planes[p - 1]);
      return sum / COUNT;
    };
    expect(rough(drawn)).toBeLessThan(rough(seen) / 5);
  });

  it('leaves what is fine as the model drew it', () => {
    const seen = new Float32Array(COUNT * 3).fill(0.5);
    const drawn = seen.map((v, i) => v + (i % 2 ? 0.05 : -0.05));
    const before = drawn.slice();
    keepBroadColor(seen, drawn, W, H);
    for (let i = 0; i < drawn.length; i += 97) {
      expect(drawn[i]).toBeCloseTo(before[i], 5);
    }
  });
});
