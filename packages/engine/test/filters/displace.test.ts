import { describe, expect, it } from 'vitest';

import {
  convolve,
  displace,
  displacedPart,
  offsetPixels,
  readKernel,
  shearPixels,
} from '../../src/filters/displace';
import type { PixelBox } from '../../src/retouch/pixels';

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

describe('Shear', () => {
  it('moves each row by its share of the curve', () => {
    const out = shearPixels(column(), (t) => t * 9, 'repeat');
    expect(at(out, 5, 0)).toBe(255);
    expect(at(out, 14, 9)).toBe(255);
    expect(at(out, 5, 9)).toBe(0);
  });
});

describe('Custom', () => {
  it('reads a kernel of 9 or 25 numbers', () => {
    expect(readKernel('0 -1 0, -1 5 -1; 0 -1 0')).toEqual([
      0, -1, 0, -1, 5, -1, 0, -1, 0,
    ]);
    expect(readKernel('1 2 3')).toBeNull();
    expect(readKernel('a b c d e f g h i')).toBeNull();
  });

  it('weighs the neighbours, divides and offsets', () => {
    const identity = [0, 0, 0, 0, 1, 0, 0, 0, 0];
    expect(convolve(column(), identity, 1, 0)).toEqual(column().data);
    // Box of nine over the column: a third where it was.
    const box = convolve(column(), Array(9).fill(1), 9, 0);
    expect(at(box, 5, 4)).toBe(85);
    expect(at(box, 4, 4)).toBe(85);
    expect(at(box, 2, 4)).toBe(0);
    // An offset lifts all.
    expect(at(convolve(column(), identity, 1, 20), 2, 4)).toBe(20);
  });
});

describe('Displace on a picture clear but for a part', () => {
  /** Something with hard sides in a clear picture. */
  const thing = (left: number, top: number) =>
    picture((x, y) =>
      x >= left && x < left + 5 && y >= top && y < top + 3
        ? [x * 12, y * 20, 90, 255]
        : [0, 0, 0, 0],
    );
  const map = picture((x, y) => [
    (x * 37) % 256,
    (y * 91 + x * 13) % 256,
    0,
    255,
  ]);
  const frame = { width: W, height: H };
  const cut = (data: Uint8ClampedArray, part: PixelBox) =>
    Uint8ClampedArray.from({ length: part.width * part.height * 4 }, (_, i) => {
      const pixel = i >> 2;
      const x = part.x + (pixel % part.width);
      const y = part.y + Math.floor(pixel / part.width);
      return data[(y * W + x) * 4 + (i % 4)];
    });

  it.each([
    ['repeat', 8, 4, 2, 2],
    ['repeat', 0, 0, 3, 2],
    ['wrap', 8, 4, 2, 2],
    ['wrap', 0, 7, 3, 2],
    ['repeat', 15, 7, -2, 1.5],
  ] as const)(
    'works out only that part, the same: %s at %i, %i',
    (edge, x, y, across, down) => {
      const art = thing(x, y);
      const part = displacedPart(
        { x, y, width: 5, height: 3 },
        frame,
        across,
        down,
        edge,
      );
      const whole = cut(displace(art, map, across, down, edge), part);
      const over = { ...part, data: cut(map.data, part) };
      expect(displace(art, over, across, down, edge, 1, part)).toEqual(whole);
      // And nothing outside it.
      const all = displace(art, map, across, down, edge);
      expect(all.filter(Boolean)).toHaveLength(whole.filter(Boolean).length);
    },
  );
});
