import { describe, expect, it } from 'vitest';

import { finish } from '../../src/selection/edging/plane';
import { cellsAt, unsureOf } from '../../src/warp/unsure';

/*
 * Someone whose mask fades over a part of them with no edge there: an arm a
 * model half misses.
 */

const SIZE = 512;
const SOFT = 12;

/** A mask whole on the left, that ends at `at` within `soft` pixels, or in the lower half fades over `fades`. */
const maskOf = (at: number, soft: number, fades: number) => {
  const mask = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const over = y < SIZE / 2 ? soft : fades;
    for (let x = 0; x < SIZE; x++) {
      mask[y * SIZE + x] =
        255 * Math.min(1, Math.max(0, (at + over / 2 - x) / over));
    }
  }
  return mask;
};
/** An even wall, someone on it as light as it or lighter. */
const picture = (mask: Uint8Array, over = 0) => {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const n = 120 + ((i % SIZE) / SIZE) * 40 + (over * mask[i]) / 255;
    pixels.set([n, n, n], i * 4);
  }
  return pixels;
};
const of = (mask: Uint8Array, over = 0) =>
  finish(
    unsureOf({
      pixels: picture(mask, over),
      mask,
      width: SIZE,
      height: SIZE,
      soft: SOFT,
      cell: 2,
    }),
  );

describe('where it isn’t clear what is the person', () => {
  it('is nowhere on a mask with an edge, hair wide even', () => {
    expect(of(maskOf(250, 2, 2))).toBeNull();
    expect(of(maskOf(250, 14, 14))).toBeNull();
    // Hair as wide as that is another color than what is behind it.
    expect(of(maskOf(250, 4, 120), 90)).toBeNull();
  });

  it('is where it fades over many pixels, and not far from there', () => {
    const unsure = of(maskOf(250, 4, 120));
    if (!unsure) throw new Error('clear everywhere');
    const share = (x: number, y: number) => cellsAt(unsure, unsure.share, x, y);
    expect(share(250, 400)).toBe(1);
    expect(share(250, 60)).toBe(0);
    expect(share(20, 400)).toBe(0);
    expect(share(490, 400)).toBe(0);
    const along = (x: number) => cellsAt(unsure, unsure.along, x, 400);
    expect(along(180)).toBeGreaterThan(0.95);
    expect(along(330)).toBeLessThan(0.05);
    for (let x = 180; x < 330; x++) {
      expect(Math.abs(along(x) - along(x + 1))).toBeLessThan(0.03);
    }
  });
});
