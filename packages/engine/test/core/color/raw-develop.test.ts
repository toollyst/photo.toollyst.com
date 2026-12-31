import { describe, expect, it } from 'vitest';

import { toSrgb } from '../../../src/core/color/color-space';
import {
  developRaw,
  developRawFloats,
  highlightKnee,
  packRawPixels,
  rawGain,
  rollOff,
  unpackRawPixels,
  whiteBalanceGains,
} from '../../../src/core/color/raw-develop';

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

  it('brings back from the camera’s data what the picture had rolled off', () => {
    // A sky four times as bright as the scene: near white at first.
    const scene = raw([
      ...Array(300).fill([0.05, 0.05, 0.05]),
      ...Array(1).fill([0.2, 0.2, 0.2]),
    ]);
    const plain = developRaw(scene);
    expect(plain[300 * 4]).toBeGreaterThan(240);
    // Two stops down from the data: the sky in its own light again, four
    // times the scene's (in linear light), not crushed against white.
    const down = developRaw(scene, { exposure: -2 });
    const linear = (byte: number) => (byte / 255) ** 2.2;
    expect(linear(down[300 * 4]) / linear(down[0])).toBeCloseTo(4, 0);
    expect(down[300 * 4]).toBeLessThan(200);
  });

  it('moves the white balance and keeps the light, and highlights move the roll-off', () => {
    const [r, g, b] = whiteBalanceGains(50, 0);
    expect(r).toBeGreaterThan(1);
    expect(b).toBeLessThan(1);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 9);
    expect(whiteBalanceGains(0, 50)[1]).toBeLessThan(1);
    const gray = raw([[0.1, 0.1, 0.1]], 4);
    const [wr, , wb] = developRaw(gray, {
      auto: false,
      exposure: 2,
      temperature: 60,
    });
    expect(wr).toBeGreaterThan(wb);
    expect(highlightKnee(-100)).toBeLessThan(highlightKnee(0));
    expect(highlightKnee(100)).toBeGreaterThan(highlightKnee(0));
    // A lower knee keeps bright light apart further down.
    expect(rollOff(0.9, highlightKnee(-100))).toBeLessThan(rollOff(0.9));
  });

  it('develops smaller for a preview, each pixel the mean of those under it', () => {
    const scene = {
      width: 4,
      height: 2,
      data: Uint16Array.from(
        [0, 0.4, 0, 0.4, 0, 0.4, 0, 0.4]
          .flatMap((v) => [v, v, v])
          .map((v) => v * 65535),
      ),
    };
    const small = developRaw(scene, { auto: false }, { width: 2, height: 1 });
    expect(small).toHaveLength(8);
    const linear = (small[0] / 255) ** 2.4;
    expect(linear).toBeGreaterThan(0.15);
    expect(linear).toBeLessThan(0.25);
  });

  it('keeps the camera’s data as a file and reads it back', () => {
    const scene = raw([[0.25, 0.5, 1]], 3);
    const back = unpackRawPixels(packRawPixels(scene).buffer);
    expect(back).toEqual(scene);
    expect(unpackRawPixels(new ArrayBuffer(8))).toBeNull();
    expect(
      unpackRawPixels(packRawPixels(scene).buffer.slice(0, 20)),
    ).toBeNull();
  });
});

describe('developing a RAW in floats', () => {
  /** A RAW of a 16-bit ramp, `steps` values from `from`, one a pixel. */
  const ramp = (from: number, steps: number) => ({
    width: steps,
    height: 1,
    data: Uint16Array.from({ length: steps * 3 }, (_, i) =>
      Math.min(65535, from + Math.floor(i / 3)),
    ),
  });

  it('gives what the bytes give, before their rounding', () => {
    const scene = raw([
      [0.01, 0.02, 0.03],
      [0.25, 0.2, 0.1],
      [0.4, 0.2, 0.05],
      [0.9, 0.95, 1],
    ]);
    for (const settings of [
      {},
      { exposure: 1.5, temperature: 40, tint: -20, highlights: -60 },
      { auto: false, exposure: -1, highlights: 80 },
    ]) {
      const bytes = developRaw(scene, settings);
      const floats = developRawFloats(scene, settings);
      expect(floats).toBeInstanceOf(Float32Array);
      expect(floats).toHaveLength(bytes.length);
      for (let i = 0; i < bytes.length; i++) {
        // The bytes' table is finer than half a level.
        expect(Math.abs(floats[i] * 255 - bytes[i])).toBeLessThan(0.51);
      }
    }
  });

  it('keeps every one of the camera’s levels the bytes merge', () => {
    // 2048 levels of the shadows: a few bytes, all of them apart in floats.
    const scene = ramp(1000, 2048);
    const bytes = developRaw(scene, { auto: false });
    const floats = developRawFloats(scene, { auto: false });
    const byteLevels = new Set<number>();
    for (let x = 0; x < 2048; x++) {
      byteLevels.add(bytes[x * 4]);
      if (x) expect(floats[x * 4]).toBeGreaterThan(floats[(x - 1) * 4]);
      // sRGB encoded, as the GPU engine's pictures are, opaque.
      expect(floats[x * 4]).toBeCloseTo(toSrgb((1000 + x) / 65535), 6);
      expect(floats[x * 4 + 3]).toBe(1);
    }
    expect(byteLevels.size).toBeLessThan(40);
  });

  it('develops smaller for a preview as the bytes do', () => {
    const scene = ramp(0, 64);
    const size = { width: 16, height: 1 };
    const bytes = developRaw(scene, { auto: false, exposure: 5 }, size);
    const floats = developRawFloats(scene, { auto: false, exposure: 5 }, size);
    expect(floats).toHaveLength(16 * 4);
    for (let i = 0; i < bytes.length; i++) {
      expect(Math.abs(floats[i] * 255 - bytes[i])).toBeLessThan(0.51);
    }
  });
});
