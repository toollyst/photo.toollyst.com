import { describe, expect, it } from 'vitest';
import { grainLevels, grainNoise, grainOnCopy } from '../../src/filters/grain';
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

describe('grain on a smaller copy', () => {
  /** How far single values spread round their mean. */
  const spread = (values: number[]) => {
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return Math.sqrt(
      values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
    );
  };

  it.each([
    [1.5, 0],
    [1.5, 50],
    [1, 0],
  ])(
    'spreads as the photo’s own seen that small: size %d, roughness %d',
    (size, roughness) => {
      const scale = 2048 / 6000;
      const side = 1200;
      const noise = { color: false, roughness, seed: 3 };
      // The photo: grains `size` wide, each read between its neighbours.
      const across = Math.ceil(side / size);
      const grains = grainLevels(across, across, noise);
      const at = (x: number, y: number) => {
        const fx = Math.min(
          across - 1.001,
          Math.max(0, (x + 0.5) / size - 0.5),
        );
        const fy = Math.min(
          across - 1.001,
          Math.max(0, (y + 0.5) / size - 0.5),
        );
        const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
        const [tx, ty] = [fx - x0, fy - y0];
        const value = (cx: number, cy: number) =>
          grains[(cy * across + cx) * 4];
        return (
          (value(x0, y0) * (1 - tx) + value(x0 + 1, y0) * tx) * (1 - ty) +
          (value(x0, y0 + 1) * (1 - tx) + value(x0 + 1, y0 + 1) * tx) * ty
        );
      };
      const small = Math.round(side * scale);
      // On a screen half the copy's size.
      const shown = Math.floor(small / 2);
      const seen: number[] = [];
      for (let y = 0; y < shown; y++) {
        for (let x = 0; x < shown; x++) {
          let sum = 0;
          let count = 0;
          const to = (v: number) => Math.floor((v * side) / shown);
          for (let py = to(y); py < to(y + 1); py++) {
            for (let px = to(x); px < to(x + 1); px++) {
              sum += at(px, py);
              count++;
            }
          }
          seen.push(sum / count);
        }
      }
      const { size: drawn, left } = grainOnCopy(size, scale);
      expect(drawn).toBe(1);
      const copy = grainLevels(small, small, { ...noise, left });
      const mine = Array.from({ length: shown * shown }, (_, i) => {
        const at = 2 * Math.floor(i / shown) * small + 2 * (i % shown);
        const four = [at, at + 1, at + small, at + small + 1];
        return four.reduce((sum, p) => sum + copy[p * 4], 0) / 4;
      });
      const ratio = spread(mine) / spread(seen);
      expect(ratio).toBeGreaterThan(0.85);
      expect(ratio).toBeLessThan(1.15);
    },
  );

  it('leaves grain as it is where it is no finer than drawn', () => {
    expect(grainOnCopy(5, 0.5)).toEqual({
      size: 2.5,
      left: { grain: 1, clump: 1 },
    });
    expect(grainOnCopy(1.5, 1).left).toEqual({ grain: 1, clump: 1 });
  });
});
