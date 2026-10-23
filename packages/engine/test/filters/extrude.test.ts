import { describe, expect, it } from 'vitest';

import { type ExtrudeSettings, extrude } from '../../src/filters/extrude';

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
});
