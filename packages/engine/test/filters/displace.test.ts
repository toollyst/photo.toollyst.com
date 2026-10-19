import { describe, expect, it } from 'vitest';

import { displace, offsetPixels } from '../../src/filters/displace';

const W = 20;
const H = 10;

function picture(color: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) data.set(color(x, y), (y * W + x) * 4);
  }
  return { data, width: W, height: H };
}

/** A white column at x = 5 on black. */
const column = () =>
  picture((x) => (x === 5 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
const at = (data: Uint8ClampedArray, x: number, y: number) =>
  data[(y * W + x) * 4];

describe('Displace', () => {
  it('leaves the picture where the map is middle gray', () => {
    const flat = picture(() => [128, 128, 128, 255]);
    expect(displace(column(), flat, 100, 100, 'repeat')).toEqual(column().data);
  });

  it('moves pixels by the map’s red across, Photoshop’s scale', () => {
    // Red 160: 32 levels over the middle, at 10 %: read 3.2 px to the right.
    const map = picture(() => [160, 128, 128, 255]);
    const out = displace(column(), map, 10, 10, 'repeat');
    expect(at(out, 2, 4)).toBe(204);
    expect(at(out, 5, 4)).toBe(0);
    // Half the size, half the scale: the same place in the picture.
    const twice = displace(column(), map, 20, 10, 'repeat', 0.5);
    expect(twice).toEqual(out);
  });

  it('wraps or repeats past the edge', () => {
    const map = picture(() => [255, 128, 128, 255]);
    const wrapped = displace(column(), map, 15, 0, 'wrap');
    // 127 × 0.15 ≈ 19 px to the right: from x = 6 reads x = 25 → 5.
    expect(at(wrapped, 6, 0)).toBeGreaterThan(200);
    const repeated = displace(column(), map, 15, 0, 'repeat');
    expect(at(repeated, 6, 0)).toBe(0);
  });
});

describe('Offset', () => {
  it('moves everything, wrapping, repeating or leaving clear', () => {
    const wrapped = offsetPixels(column(), 17, 0, 'wrap');
    expect(at(wrapped, 2, 3)).toBe(255);
    const clear = offsetPixels(column(), 3, 0, 'transparent');
    expect(at(clear, 8, 3)).toBe(255);
    expect(clear[(3 * W + 1) * 4 + 3]).toBe(0);
    const held = offsetPixels(column(), -10, 0, 'repeat');
    expect(at(held, 19, 3)).toBe(0);
    expect(held[(3 * W + 19) * 4 + 3]).toBe(255);
  });
});
