import { describe, expect, it } from 'vitest';

import {
  normalizeSymbols,
  type SymbolInstance,
  spraySymbols,
  stainPixels,
  stainRgb,
  symbolism,
} from '../../../src/core/path/symbols';

const BOX = { width: 400, height: 200 };
const one = (x: number, y: number, extra: Partial<SymbolInstance> = {}) => ({
  x,
  y,
  size: 10,
  rotation: 0,
  opacity: 100,
  ...extra,
});
/** A stroke across the box's middle, pixels. */
const across = Array.from({ length: 21 }, (_, i) => ({
  x: 20 + i * 18,
  y: 100,
}));

describe('Symbol Sprayer', () => {
  it('lays copies along the stroke, closer with more density, the same each time', () => {
    const stroke = { points: across, radius: 20 };
    const sparse = spraySymbols([], stroke, BOX, { density: 2, size: 10 });
    const dense = spraySymbols([], stroke, BOX, { density: 8, size: 10 });
    expect(dense.length).toBeGreaterThan(sparse.length * 3);
    expect(spraySymbols([], stroke, BOX, { density: 8, size: 10 })).toEqual(
      dense,
    );
    for (const copy of dense) {
      expect(Math.abs(copy.y * 200 - 100)).toBeLessThan(20);
      expect(copy.size).toBe(10);
    }
  });

  it('varies size and turn when asked, or turns them along the stroke', () => {
    const stroke = { points: across, radius: 20 };
    const varied = spraySymbols([], stroke, BOX, {
      density: 5,
      size: 10,
      sizeVary: 50,
      rotationVary: 90,
    });
    expect(new Set(varied.map((each) => each.size)).size).toBeGreaterThan(3);
    const down = Array.from({ length: 10 }, (_, i) => ({ x: 200, y: i * 20 }));
    const along = spraySymbols([], { points: down, radius: 10 }, BOX, {
      density: 5,
      size: 10,
      alongStroke: true,
    });
    expect(along.at(-1)?.rotation).toBeCloseTo(90, 5);
  });
});

describe('symbolism tools', () => {
  const stroke = (x: number, y: number) => ({
    points: [
      { x, y },
      { x: x + 10, y },
    ],
    radius: 40,
  });

  it('shift pushes the copies under it the way it goes; the far ones stay', () => {
    const [near, far] = symbolism(
      [one(0.5, 0.5), one(0.05, 0.05)],
      'shift',
      stroke(200, 100),
      BOX,
      { intensity: 10 },
    );
    expect(near.x).toBeGreaterThan(0.5);
    expect(far).toEqual(one(0.05, 0.05));
  });

  it('scrunch pulls them together, or apart reversed', () => {
    const pair = [one(0.45, 0.5), one(0.55, 0.5)];
    const together = symbolism(pair, 'scrunch', stroke(200, 100), BOX, {
      intensity: 10,
    });
    expect(together[1].x - together[0].x).toBeLessThan(0.1);
    const apart = symbolism(pair, 'scrunch', stroke(200, 100), BOX, {
      intensity: 10,
      reverse: true,
    });
    expect(apart[1].x - apart[0].x).toBeGreaterThan(0.1);
  });

  it('size, spin, stain, screen and remove', () => {
    const at = stroke(200, 100);
    const options = { intensity: 10 };
    expect(
      symbolism([one(0.5, 0.5)], 'size', at, BOX, options)[0].size,
    ).toBeGreaterThan(10);
    expect(
      symbolism([one(0.5, 0.5)], 'size', at, BOX, {
        ...options,
        reverse: true,
      })[0].size,
    ).toBeLessThan(10);
    const down = {
      points: [
        { x: 200, y: 90 },
        { x: 200, y: 110 },
      ],
      radius: 40,
    };
    expect(
      symbolism([one(0.5, 0.5)], 'spin', down, BOX, options)[0].rotation,
    ).toBeGreaterThan(0);
    const stained = symbolism([one(0.5, 0.5)], 'stain', at, BOX, {
      ...options,
      color: '#FF0000',
    })[0];
    expect(stained).toMatchObject({ tint: '#ff0000' });
    expect(stained.tintAmount).toBeGreaterThan(0);
    expect(
      symbolism([one(0.5, 0.5)], 'screen', at, BOX, options)[0].opacity,
    ).toBeLessThan(100);
    expect(
      symbolism([one(0.5, 0.5), one(0.05, 0.05)], 'remove', at, BOX, options),
    ).toEqual([one(0.05, 0.05)]);
  });
});

describe('symbol copies as values', () => {
  it('keeps them in range and drops what is not a copy', () => {
    expect(
      normalizeSymbols([
        { x: 0.5, y: 0.5, size: 1000, rotation: 370, opacity: 150 },
        { x: 'a' },
        { x: 0.1, y: 0.1, size: 5, tint: '#00FF00', tintAmount: 0 },
      ]),
    ).toEqual([
      { x: 0.5, y: 0.5, size: 400, rotation: 10, opacity: 100 },
      { x: 0.1, y: 0.1, size: 5, rotation: 0, opacity: 100 },
    ]);
  });

  it('a stain keeps the light and takes the tint’s hue', () => {
    const [r, g, b] = stainRgb([128, 128, 128], [255, 0, 0], 1);
    expect(r).toBeGreaterThan(g);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(128, 0);
  });
});

describe('a picture stained', () => {
  it('has the bytes each pixel’s color stained alone has, and clear pixels as they were', () => {
    let seed = 11;
    const byte = () => {
      seed = (seed * 48271) % 2147483647;
      return seed % 256;
    };
    const tints: [number, number, number][] = [
      [255, 0, 0],
      [0, 90, 200],
      [255, 255, 255],
      [0, 0, 0],
      [130, 129, 131],
      [128, 128, 128],
    ];
    for (const tint of tints) {
      for (const amount of [0, 0.01, 0.37, 0.7, 1]) {
        const before = Uint8ClampedArray.from({ length: 4 * 3000 }, (_, i) =>
          i % 4 === 3 && i % 5 === 0 ? 0 : byte(),
        );
        // Every gray, where the tint leaves 0–255 first and last.
        for (let v = 0; v < 256; v++) before.set([v, v, v, 255], v * 4);
        const alone = before.slice();
        for (let i = 0; i < alone.length; i += 4) {
          const [r, g, b, a] = before.subarray(i, i + 4);
          if (a) alone.set(stainRgb([r, g, b], tint, amount), i);
        }
        const stained = before.slice();
        stainPixels(stained, tint, amount);
        expect(stained, `${tint} at ${amount}`).toEqual(alone);
      }
    }
  });
});
