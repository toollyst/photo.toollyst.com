import { describe, expect, it } from 'vitest';

import { clouds, lensFlare, lighting } from '../../src/filters/render';

const flat = (w: number, h: number, v: number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) data.set([v, v, v, 255], p * 4);
  return data;
};
const red = (data: Uint8ClampedArray, w: number, x: number, y: number) =>
  data[(y * w + x) * 4];

const CLOUDS = {
  size: 25,
  detail: 4,
  roughness: 50,
  seed: 1,
  from: [0, 0, 0] as const,
  to: [255, 255, 255] as const,
  fibers: false,
};

describe('render filters', () => {
  it('clouds fill the range, match at any size and change with the seed', () => {
    const big = flat(200, 100, 0);
    clouds(big, 200, 100, CLOUDS);
    const values = Array.from({ length: 200 * 100 }, (_, p) => big[p * 4]);
    expect(Math.min(...values)).toBeLessThan(70);
    expect(Math.max(...values)).toBeGreaterThan(185);
    const small = flat(100, 50, 0);
    clouds(small, 100, 50, CLOUDS);
    // The same place, half the pixels: about the same cloud.
    expect(
      Math.abs(red(small, 100, 30, 20) - red(big, 200, 60, 40)),
    ).toBeLessThan(12);
    const other = flat(200, 100, 0);
    clouds(other, 200, 100, { ...CLOUDS, seed: 2 });
    expect(other).not.toEqual(big);
  });

  it('a lens flare brightens round the light and not far off', () => {
    const data = flat(200, 100, 40);
    lensFlare(data, 200, 100, {
      x: 0.25,
      y: 0.3,
      brightness: 100,
      lens: 'zoom',
      color: [255, 255, 255],
    });
    expect(red(data, 200, 50, 30)).toBeGreaterThan(240);
    expect(red(data, 200, 199, 99)).toBeLessThan(60);
  });

  it('a movie prime draws no hard ring, and its streak runs cool', () => {
    const w = 400;
    const h = 200;
    const data = flat(w, h, 20);
    lensFlare(data, w, h, {
      x: 0.5,
      y: 0.5,
      brightness: 100,
      lens: 'movie',
      color: [255, 255, 255],
    });
    // Straight down from the light, past the glow: no step where a ring was.
    const down = [16, 20, 24].map((d) => red(data, w, 200, 100 + d));
    expect(down[1] - (down[0] + down[2]) / 2).toBeLessThan(3);
    // Far along the streak, the light is blue more than red.
    const at = (100 * w + 330) * 4;
    expect(data[at + 2]).toBeGreaterThan(data[at] + 4);
  });

  it('a zoom lens’s halo splits its colors, red outside and blue inside', () => {
    const w = 400;
    const h = 200;
    const data = flat(w, h, 20);
    lensFlare(data, w, h, {
      x: 0.5,
      y: 0.5,
      brightness: 100,
      lens: 'zoom',
      color: [255, 255, 255],
    });
    // The halo is a tenth of the shorter side (20 px) round the light, above it.
    const outer = ((100 - 22) * w + 200) * 4;
    const inner = ((100 - 18) * w + 200) * 4;
    expect(data[outer] - data[outer + 2]).toBeGreaterThan(0);
    expect(data[inner + 2] - data[inner]).toBeGreaterThan(0);
  });

  it('a spot light lights where it points and leaves the rest dim', () => {
    const data = flat(100, 100, 120);
    lighting(data, 100, 100, {
      kind: 'spot',
      x: 0.5,
      y: 0.5,
      toX: 0.5,
      toY: 0.5,
      spread: 20,
      intensity: 100,
      ambience: 0,
      color: [255, 255, 255],
      height: 0,
    });
    expect(red(data, 100, 50, 50)).toBeGreaterThan(150);
    expect(red(data, 100, 2, 2)).toBeLessThan(70);
  });

  it('the bump lights the side of a ridge facing the lamp', () => {
    const data = flat(60, 20, 60);
    for (let y = 0; y < 20; y++) {
      for (let x = 28; x < 32; x++) data.set([220, 220, 220], (y * 60 + x) * 4);
    }
    lighting(data, 60, 20, {
      kind: 'infinite',
      x: 0,
      y: 0.5,
      toX: 0.5,
      toY: 0.5,
      spread: 30,
      intensity: 100,
      ambience: 0,
      color: [255, 255, 255],
      height: 100,
    });
    // The ridge's left rise faces the lamp on the left.
    expect(red(data, 60, 28, 10)).toBeGreaterThan(red(data, 60, 31, 10));
  });
});
