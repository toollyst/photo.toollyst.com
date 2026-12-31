import { describe, expect, it } from 'vitest';
import { boxBlur } from '../../src/core/pixels/box-blur';
import { deblurCorrection } from '../../src/filters/deblur';
import { sharpenPixels } from '../../src/filters/detail';

const W = 96;
const H = 24;

/** An upright edge from 40 to 200 at x 48, softened by `blur` (x → weights by offset). */
function softEdge(weights: (dx: number, dy: number) => number, reach: number) {
  const sharp = (x: number) => (x < 48 ? 40 : 200);
  const light = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0;
      let total = 0;
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const w = weights(dx, dy);
          if (!w) continue;
          sum += sharp(Math.min(W - 1, Math.max(0, x + dx))) * w;
          total += w;
        }
      }
      light[y * W + x] = sum / total;
    }
  }
  return light;
}

/** How many pixels the middle row takes to climb from 10% to 90% of the edge. */
function edgeWidth(light: Float32Array) {
  const row = (H / 2) * W;
  const low = 40 + 0.1 * 160;
  const high = 40 + 0.9 * 160;
  let first = -1;
  let last = -1;
  for (let x = 0; x < W; x++) {
    const v = light[row + x];
    if (first < 0 && v > low) first = x;
    if (last < 0 && v >= high) last = x;
  }
  return last - first;
}

const plus = (light: Float32Array, correction: Float32Array) =>
  light.map((v, i) => v + correction[i]);

describe('Smart Sharpen’s Remove', () => {
  it('narrows an edge blurred by motion along the motion, not across it', () => {
    const moved = softEdge((_, dy) => (dy === 0 ? 1 : 0), 4);
    const before = edgeWidth(moved);
    const along = plus(
      moved,
      deblurCorrection(moved, W, H, { kind: 'motion', length: 8, angle: 0 }),
    );
    const across = plus(
      moved,
      deblurCorrection(moved, W, H, { kind: 'motion', length: 8, angle: 90 }),
    );
    expect(edgeWidth(along)).toBeLessThan(before * 0.6);
    // A blur along the edge leaves an upright edge as it was.
    expect(edgeWidth(across)).toBe(before);
  });

  it('narrows an edge blurred by a lens, and leaves a flat picture flat', () => {
    const lens = softEdge((dx, dy) => (dx * dx + dy * dy <= 9 ? 1 : 0), 3);
    const before = edgeWidth(lens);
    const after = plus(
      lens,
      deblurCorrection(lens, W, H, { kind: 'lens', radius: 3 }),
    );
    expect(edgeWidth(after)).toBeLessThan(before * 0.7);
    for (const v of after) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(255);
    }
    // A big blur, undone on a smaller copy.
    const wide = softEdge((dx, dy) => (dx * dx + dy * dy <= 100 ? 1 : 0), 10);
    const undone = plus(
      wide,
      deblurCorrection(wide, W, H, { kind: 'lens', radius: 10 }),
    );
    expect(edgeWidth(undone)).toBeLessThan(edgeWidth(wide) * 0.8);
    const flat = new Float32Array(W * H).fill(120);
    const none = deblurCorrection(flat, W, H, { kind: 'lens', radius: 3 });
    expect(Math.max(...none.map(Math.abs))).toBeLessThan(1e-3);
  });
});

/** A gray picture: stripes of `low` and `high`, two pixels wide, over a noise of σ `grain`. */
function stripes(low: number, high: number, grain = 0) {
  const data = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  const next = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  for (let p = 0; p < W * H; p++) {
    const v = (p % W) % 4 < 2 ? low : high;
    const n = Math.round(v + next() * grain * 3.4);
    data.set([n, n, n, 255], p * 4);
  }
  return data;
}

const soft = (data: Uint8ClampedArray) => {
  const copy = data.slice();
  boxBlur(copy, W, H, 1);
  return copy;
};
const SHARP = { amount: 150, threshold: 0, detail: 100, masking: 0 };
const moved = (before: Uint8ClampedArray, after: Uint8ClampedArray) =>
  before.reduce((sum, v, i) => sum + Math.abs(v - after[i]), 0);

describe('Smart Sharpen’s fades and noise', () => {
  it('leaves the shadows, or the highlights, alone when faded', () => {
    for (const [low, high, side] of [
      [10, 40, 'shadowFade'],
      [215, 245, 'highlightFade'],
    ] as const) {
      const picture = stripes(low, high);
      const plain = picture.slice();
      sharpenPixels(plain, soft(picture), W, H, SHARP);
      expect(moved(picture, plain)).toBeGreaterThan(1000);
      const faded = picture.slice();
      sharpenPixels(faded, soft(picture), W, H, {
        ...SHARP,
        [side]: 100,
        shadowTone: 50,
        highlightTone: 50,
      });
      expect(moved(picture, faded)).toBeLessThan(moved(picture, plain) * 0.3);
    }
  });

  it('brings up less grain with Reduce noise', () => {
    const flat = stripes(120, 120, 6);
    const spread = (data: Uint8ClampedArray) => {
      let sum = 0;
      let squares = 0;
      for (let p = 0; p < W * H; p++) {
        sum += data[p * 4];
        squares += data[p * 4] ** 2;
      }
      const mean = sum / (W * H);
      return Math.sqrt(squares / (W * H) - mean * mean);
    };
    const loud = flat.slice();
    sharpenPixels(loud, soft(flat), W, H, SHARP);
    const quiet = flat.slice();
    sharpenPixels(quiet, soft(flat), W, H, { ...SHARP, noise: 100 });
    expect(spread(quiet)).toBeLessThan(spread(loud) * 0.8);
  });
});
