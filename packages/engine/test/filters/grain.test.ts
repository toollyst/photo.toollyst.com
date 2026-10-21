import { describe, expect, it } from 'vitest';
import { grainNoise } from '../../src/filters/grain';
import { seededRandom } from '../../src/render/random';

const W = 120;
const H = 120;

/** How far the means of 6 × 6 blocks spread: how clumped the grain is. */
function blockSpread(data: Uint8ClampedArray) {
  const means: number[] = [];
  for (let by = 0; by < H; by += 6) {
    for (let bx = 0; bx < W; bx += 6) {
      let sum = 0;
      for (let y = by; y < by + 6; y++) {
        for (let x = bx; x < bx + 6; x++) sum += data[(y * W + x) * 4];
      }
      means.push(sum / 36);
    }
  }
  const mean = means.reduce((a, b) => a + b, 0) / means.length;
  return Math.sqrt(
    means.reduce((a, b) => a + (b - mean) ** 2, 0) / means.length,
  );
}

describe('grain roughness', () => {
  it('is plain seeded noise at 0, as grain always was', () => {
    const next = seededRandom(7);
    const data = grainNoise(4, 1, { color: false, roughness: 0, seed: 7 });
    for (let p = 0; p < 4; p++) {
      const gray = Math.round(next() * 255);
      expect(Array.from(data.slice(p * 4, p * 4 + 4))).toEqual([
        gray,
        gray,
        gray,
        255,
      ]);
    }
  });

  it('clumps the grain, the same each time for a seed', () => {
    const even = grainNoise(W, H, { color: false, roughness: 0, seed: 3 });
    const rough = grainNoise(W, H, { color: false, roughness: 100, seed: 3 });
    expect(blockSpread(rough)).toBeGreaterThan(blockSpread(even) * 2);
    expect(grainNoise(W, H, { color: true, roughness: 60, seed: 3 })).toEqual(
      grainNoise(W, H, { color: true, roughness: 60, seed: 3 }),
    );
  });
});
