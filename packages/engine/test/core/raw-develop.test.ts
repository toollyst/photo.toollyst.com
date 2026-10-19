import { describe, expect, it } from 'vitest';

import { developRaw, rawGain, rollOff } from '../../src/core/raw-develop';

/** A RAW of `pixels` (linear 0–1 RGB), each repeated `times`. */
const raw = (pixels: [number, number, number][], times = 1) => {
  const all = pixels.flatMap((pixel) => Array(times).fill(pixel));
  return {
    width: all.length,
    height: 1,
    data: Uint16Array.from(all.flat().map((value) => value * 65535)),
  };
};

describe('developing a RAW', () => {
  it('brings the brightest ordinary light near white, never down', () => {
    // A dim picture: its brightest at a quarter.
    expect(rawGain(raw([[0.25, 0.2, 0.1]], 100))).toBeCloseTo(3.6, 1);
    // Already up to the sensor's top: left as it is.
    expect(rawGain(raw([[1, 1, 1]], 100))).toBe(1);
    // At most three stops.
    expect(rawGain(raw([[0.01, 0.01, 0.01]], 100))).toBe(8);
  });

  it('ignores a few specular highlights when it sets the exposure', () => {
    const scene = raw([
      ...Array(995).fill([0.25, 0.25, 0.25]),
      ...Array(5).fill([1, 1, 1]),
    ]);
    expect(rawGain(scene)).toBeCloseTo(3.6, 1);
  });

  it('rolls highlights off without clipping, keeping their hue', () => {
    expect(rollOff(0.5)).toBe(0.5);
    expect(rollOff(1)).toBeLessThan(1);
    expect(rollOff(1)).toBeGreaterThan(rollOff(0.9));
    // Brightened past white: still in order, still orange.
    const [r, g, b] = developRaw(
      raw([
        [0.25, 0.25, 0.25],
        [0.4, 0.2, 0.05],
      ]),
    ).slice(4, 7);
    expect(r).toBeLessThan(255);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it('takes exposure on top, and gives opaque sRGB bytes', () => {
    const scene = raw([[0.1, 0.1, 0.1]], 10);
    const plain = developRaw(scene);
    const darker = developRaw(scene, { exposure: -1 });
    expect(darker[0]).toBeLessThan(plain[0]);
    expect(plain[3]).toBe(255);
    expect(plain).toHaveLength(40);
  });
});
