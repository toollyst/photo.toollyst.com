import { describe, expect, it } from 'vitest';

import {
  EXTRUDE_COLOR,
  EXTRUDE_LIGHTS,
  type ExtrudeSettings,
  extrude,
  extrudeMap,
} from '../../src/filters/extrude';
import { extrudeBefore } from './extrude-before';

const W = 60;
const H = 60;

/** Left half red, right half blue. */
function halves() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let q = 0; q < W * H; q++) {
    data.set(q % W < W / 2 ? [200, 0, 0, 255] : [0, 0, 200, 255], q * 4);
  }
  return { data, width: W, height: H };
}
const at = (data: Uint8ClampedArray, x: number, y: number) => [
  ...data.slice((y * W + x) * 4, (y * W + x) * 4 + 3),
];

const SETTINGS: ExtrudeSettings = {
  type: 'blocks',
  size: 10,
  depth: 30,
  depthBy: 'level',
  solid: true,
  maskIncomplete: false,
};

describe('Extrude', () => {
  it('leaves the picture flat with no depth', () => {
    const out = extrude(halves(), { ...SETTINGS, depth: 0 });
    expect(out).toEqual(halves().data);
  });

  it('raises blocks out from the middle, showing their sides', () => {
    // Heights apart: the taller blocks' sides show over the lower ones.
    const out = extrude(halves(), { ...SETTINGS, depthBy: 'random' });
    expect(out).not.toEqual(halves().data);
    // A corner block's face moved out: the very corner shows its face color.
    expect(at(out, 0, 0)).toEqual([200, 0, 0]);
    // Sides are the tile's color, darker.
    const seen = new Set<string>();
    for (let q = 0; q < out.length; q += 4) {
      if (out[q + 2] === 0 && out[q] > 0 && out[q] < 200)
        seen.add(String(out[q]));
    }
    expect(seen.size).toBeGreaterThan(0);
    // Alpha is the picture's.
    for (let q = 3; q < out.length; q += 4) expect(out[q]).toBe(255);
  });

  it('builds pyramids of shaded faces, the same each time', () => {
    const settings = {
      ...SETTINGS,
      type: 'pyramids' as const,
      depthBy: 'random' as const,
    };
    const out = extrude(halves(), settings);
    const reds = new Set<number>();
    for (let q = 0; q < W * (H / 2) * 4; q += 4)
      if (out[q + 2] === 0) reds.add(out[q]);
    expect(reds.size).toBeGreaterThanOrEqual(3);
    expect(extrude(halves(), settings)).toEqual(out);
  });

  it('keeps tiles the edge cuts flat when asked', () => {
    const odd = {
      data: halves().data.slice(0, 55 * W * 4),
      width: W,
      height: 55,
    };
    const out = extrude(odd, {
      ...SETTINGS,
      maskIncomplete: true,
      depth: 0.01,
    });
    expect(at(out, 5, 52)).toEqual([200, 0, 0]);
  });

  it('draws the same blocks on unrounded levels, only not rounded', () => {
    // Shaded sides: an odd level × the light lands between levels.
    const odd = halves();
    for (let i = 0; i < odd.data.length; i++) {
      if (odd.data[i] === 200) odd.data[i] = 201;
    }
    for (const type of ['blocks', 'pyramids'] as const) {
      const settings = { ...SETTINGS, type, depthBy: 'random' as const };
      const bytes = extrude(odd, settings);
      const floats = extrude(
        { ...odd, data: Float32Array.from(odd.data) },
        settings,
      );
      expect(floats).toBeInstanceOf(Float32Array);
      let apart = 0;
      let between = 0;
      for (let i = 0; i < bytes.length; i++) {
        apart = Math.max(apart, Math.abs(floats[i] - bytes[i]));
        if (!Number.isInteger(floats[i])) between++;
      }
      expect(apart).toBeLessThanOrEqual(0.5);
      expect(between).toBeGreaterThan(0);
    }
  });

  /** A picture of every kind of tile: noise over a ramp, `width` × `height`, levels 0–255 (bytes) and unrounded (floats). */
  function noisy(width: number, height: number) {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const floats = new Float32Array(width * height * 4);
    for (let q = 0; q < width * height; q++) {
      const x = q % width;
      for (let c = 0; c < 3; c++) {
        floats[q * 4 + c] = Math.fround(
          Math.min(1, (x / width) * 0.6 + random() * 0.4) * (c === 1 ? 0.8 : 1),
        );
      }
      floats[q * 4 + 3] = Math.fround(0.5 + random() * 0.5);
    }
    return floats;
  }
  const EVERY: ExtrudeSettings[] = [];
  for (const type of ['blocks', 'pyramids'] as const)
    for (const depthBy of ['random', 'level'] as const)
      for (const solid of [false, true])
        for (const maskIncomplete of [false, true])
          for (const [size, depth] of [
            [7, 40],
            [2.6, 9],
            [13, 120],
          ])
            EVERY.push({ type, depthBy, solid, maskIncomplete, size, depth });

  it('draws what it drew before, to the bit, on bytes and floats', () => {
    const [width, height] = [53, 41];
    const floats = noisy(width, height);
    const bytes = Uint8ClampedArray.from(floats, (v) => v * 255);
    const levels = floats.map((v) => v * 255);
    for (const settings of EVERY) {
      const picture = { data: bytes, width, height };
      expect(extrude(picture, settings)).toEqual(
        extrudeBefore(picture, settings),
      );
      const unrounded = { data: levels, width, height };
      expect(extrude(unrounded, settings)).toEqual(
        extrudeBefore(unrounded, settings),
      );
    }
  });

  it('paints tiles of one height in the order it did: furthest first, then as they came', () => {
    // Flat pictures (every tile as high: the order is the distance's, and
    // tiles as far from the middle as each other as they came), one under
    // black (−0 heights), one past white.
    const [width, height] = [36, 28];
    for (const level of [0.4, -0.3, 1.7]) {
      const floats = new Float32Array(width * height * 4).fill(level * 255);
      for (const settings of EVERY.filter((each) => each.depthBy === 'level')) {
        const picture = { data: floats, width, height };
        expect(extrude(picture, settings)).toEqual(
          extrudeBefore(picture, settings),
        );
      }
    }
  });

  it("maps every pixel to what it shows: the GPU engine's paint gives the floats the CPU draws", () => {
    // The pass in `layers/stylize/gpu.ts`, as its WGSL works it in floats.
    const [width, height] = [53, 41];
    const floats = noisy(width, height);
    const levels = floats.map((v) => v * 255);
    for (const settings of EVERY) {
      const { map, colors, columns } = extrudeMap(
        width,
        height,
        settings,
        (x, y, w, h) => {
          const sum = [0, 0, 0];
          for (let j = y; j < y + h; j++)
            for (let i = x; i < x + w; i++)
              for (let c = 0; c < 3; c++)
                sum[c] += Math.fround(floats[(j * width + i) * 4 + c] * 255);
          return [sum[0] / (w * h), sum[1] / (w * h), sum[2] / (w * h)];
        },
      );
      const drawn = extrudeBefore({ data: levels, width, height }, settings);
      let apart = 0;
      let painted = 0;
      for (let p = 0; p < width * height; p++) {
        const code = map[p];
        for (let c = 0; c < 4; c++) {
          let v = floats[p * 4 + c];
          if (c < 3 && code >= EXTRUDE_COLOR) {
            const tile = code & 0x0fffffff;
            expect(tile % columns).toBeLessThan(columns);
            v = Math.fround(
              Math.fround((colors[tile]?.[c] ?? Number.NaN) / 255) *
                Math.fround(EXTRUDE_LIGHTS[(code >>> 28) & 7]),
            );
          } else if (c < 3 && code !== 0) {
            v = floats[(code - 1) * 4 + c];
          }
          if (c === 0 && code !== 0) painted++;
          apart = Math.max(apart, Math.abs(v - drawn[p * 4 + c] / 255));
        }
      }
      expect(painted).toBeGreaterThan(0);
      // Only floats' rounding apart: the same pixels, from the same places.
      expect(apart).toBeLessThan(1e-6);
    }
  });
});
