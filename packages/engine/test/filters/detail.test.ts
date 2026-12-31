import { describe, expect, it } from 'vitest';
import { boxBlur } from '../../src/core/pixels/box-blur';
import { reduceNoise, sharpenPixels } from '../../src/filters/detail';

const W = 64;
const H = 32;

/** A step from dark to light down the middle, with a little grain in each half. */
function edge(grain = 0, seed = 1) {
  let s = seed;
  const random = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647 - 0.5;
  };
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const base = x < W / 2 ? 60 : 190;
      const i = (y * W + x) * 4;
      data[i] = base + random() * grain;
      data[i + 1] = base + random() * grain;
      data[i + 2] = base + random() * grain;
      data[i + 3] = 255;
    }
  }
  return data;
}

const blurred = (data: Uint8ClampedArray) => {
  const copy = data.slice();
  boxBlur(copy, W, H, 2);
  return copy;
};

const SHARP = { amount: 150, threshold: 0, detail: 100, masking: 0 };

describe('sharpening as Lightroom’s Detail panel', () => {
  it('at Detail 100 and no masking, is a plain unsharp mask', () => {
    const data = edge();
    const soft = blurred(data);
    const want = data.slice();
    for (let i = 0; i < want.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        want[i + c] += (data[i + c] - soft[i + c]) * 1.5;
      }
    }
    sharpenPixels(data, soft, W, H, SHARP);
    expect(data).toEqual(want);
  });

  it('holds back halos at a low Detail', () => {
    const free = edge();
    sharpenPixels(free, blurred(free), W, H, SHARP);
    const held = edge();
    sharpenPixels(held, blurred(held), W, H, { ...SHARP, detail: 0 });
    const at = (data: Uint8ClampedArray, x: number) => data[(10 * W + x) * 4];
    // Just inside the dark side: free overshoots far below 60, held a little.
    expect(60 - at(free, W / 2 - 1)).toBeGreaterThan(40);
    expect(60 - at(held, W / 2 - 1)).toBeLessThanOrEqual(6);
  });

  it('with masking, sharpens the edge and leaves grain on flat parts', () => {
    const grainy = edge(16);
    const before = grainy.slice();
    sharpenPixels(grainy, blurred(grainy), W, H, { ...SHARP, masking: 60 });
    const flat = (10 * W + 8) * 4;
    expect(grainy[flat]).toBe(before[flat]);
    const side = (10 * W + W / 2 - 1) * 4;
    expect(grainy[side]).toBeLessThan(before[side] - 10);
  });
});

/** The spread of what `of` reads at each pixel (by its byte index) over the dark half. */
function spread(of: (i: number) => number) {
  const values: number[] = [];
  for (let y = 4; y < H - 4; y++) {
    for (let x = 4; x < W / 2 - 6; x++) values.push(of((y * W + x) * 4));
  }
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(
    values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
  );
}

const NONE = {
  luminance: 0,
  luminanceDetail: 50,
  luminanceContrast: 0,
  color: 0,
  colorDetail: 50,
  colorSmoothness: 50,
};

describe('noise reduction', () => {
  it('evens out color speckle and grain, keeping the edge', () => {
    const noisy = edge(40);
    const chroma = (data: Uint8ClampedArray) => (i: number) =>
      data[i] - data[i + 1];
    const light = (data: Uint8ClampedArray) => (i: number) =>
      data[i] + data[i + 1] + data[i + 2];
    const colorOnly = noisy.slice();
    reduceNoise(colorOnly, W, H, { ...NONE, color: 100 });
    expect(spread(chroma(colorOnly))).toBeLessThan(spread(chroma(noisy)) / 3);
    const both = noisy.slice();
    reduceNoise(both, W, H, { ...NONE, color: 100, luminance: 100 });
    expect(spread(light(both))).toBeLessThan(spread(light(noisy)) / 2);
    // The edge is still a step.
    const at = (x: number) => both[(16 * W + x) * 4];
    expect(at(W / 2 + 2) - at(W / 2 - 3)).toBeGreaterThan(100);
  });

  it('does nothing at zero', () => {
    const noisy = edge(40);
    const kept = noisy.slice();
    reduceNoise(kept, W, H, NONE);
    expect(kept).toEqual(noisy);
  });

  it('leaves a flat picture as it was, not half a level brighter', () => {
    // Every gray, odd ones too: the bytes round to the nearest level.
    for (const level of [0, 1, 37, 101, 128, 201, 254, 255]) {
      const flat = new Uint8ClampedArray(W * H * 4).fill(level);
      for (let i = 3; i < flat.length; i += 4) flat[i] = 255;
      const kept = flat.slice();
      reduceNoise(kept, W, H, { ...NONE, color: 60, luminance: 60 });
      expect(kept).toEqual(flat);
    }
  });
});
