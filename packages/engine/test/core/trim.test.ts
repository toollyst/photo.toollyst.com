import { describe, expect, test } from 'vitest';

import { FLOAT_TRIM, trimBox, trimBoxOfFloats } from '../../src/core/trim';

const ALL = { top: true, bottom: true, left: true, right: true };

/** A `width` × `height` picture of `fill`, with `dot` at the given pixels. */
function picture(
  width: number,
  height: number,
  fill: number[],
  dots: [number, number][],
  dot = [255, 0, 0, 255],
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) data.set(fill, p * 4);
  for (const [x, y] of dots) data.set(dot, (y * width + x) * 4);
  return data;
}

describe('trimBox', () => {
  test('cuts the clear edges around what is drawn', () => {
    const data = picture(
      10,
      8,
      [0, 0, 0, 0],
      [
        [2, 1],
        [6, 5],
      ],
    );
    expect(trimBox(data, 10, 8, 'clear', ALL)).toEqual({
      x: 2,
      y: 1,
      width: 5,
      height: 5,
    });
  });

  test('only the sides asked', () => {
    const data = picture(10, 8, [0, 0, 0, 0], [[4, 3]]);
    expect(
      trimBox(data, 10, 8, 'clear', { ...ALL, left: false, bottom: false }),
    ).toEqual({ x: 0, y: 3, width: 5, height: 5 });
  });

  test('by a corner’s color', () => {
    const white = [255, 255, 255, 255];
    const data = picture(6, 6, white, [[2, 2]]);
    expect(trimBox(data, 6, 6, 'top-left', ALL)).toEqual({
      x: 2,
      y: 2,
      width: 1,
      height: 1,
    });
    // Red all round but a white dot: trimmed by the bottom right's red.
    const red = picture(6, 6, [255, 0, 0, 255], [[1, 3]], white);
    expect(trimBox(red, 6, 6, 'bottom-right', ALL)).toEqual({
      x: 1,
      y: 3,
      width: 1,
      height: 1,
    });
  });

  test('null when all of it is that color, or nothing is cut', () => {
    expect(trimBox(picture(4, 4, [0, 0, 0, 0], []), 4, 4, 'clear', ALL)).toBe(
      null,
    );
    const full = picture(3, 3, [9, 9, 9, 255], []);
    expect(trimBox(full, 3, 3, 'clear', ALL)).toBeNull();
  });
});

/*
 * RT-106: the GPU engine trims its own floats. A resample leaves noise a
 * level of 255 could never hold (an ulp off the corner's color, alpha
 * tails of 1e-6 around what is drawn): within half a level it is the
 * same, as the 8-bit engine would round it; past that it counts.
 */
describe('trimBoxOfFloats', () => {
  /** Floats 0–1: `fill`, with `dot` at the given pixels. */
  function floats(
    width: number,
    height: number,
    fill: number[],
    dots: [number, number][],
    dot = [1, 0, 0, 1],
  ) {
    const data = new Float32Array(width * height * 4);
    for (let p = 0; p < width * height; p++) data.set(fill, p * 4);
    for (const [x, y] of dots) data.set(dot, (y * width + x) * 4);
    return data;
  }

  test('holds within half a level of 255', () => {
    expect(FLOAT_TRIM).toBeLessThanOrEqual(0.5 / 255);
    expect(FLOAT_TRIM).toBeGreaterThan(0);
  });

  test('alpha tails a resample leaves are clear', () => {
    const data = floats(10, 8, [0.3, 0.2, 0.1, 1e-6], [[4, 3]]);
    // A tail just under half a level, the far corner's.
    data.set([0.9, 0.9, 0.9, 0.49 / 255], (7 * 10 + 9) * 4);
    expect(trimBoxOfFloats(data, 10, 8, 'clear', ALL)).toEqual({
      x: 4,
      y: 3,
      width: 1,
      height: 1,
    });
  });

  test('an ulp off the corner’s color is that color', () => {
    const white = [1, 1, 1, 1];
    const data = floats(6, 6, white, [[2, 2]], [0, 0, 0, 1]);
    data.set([1 - 1e-7, 1, 1 + 1e-7, 1], (5 * 6 + 5) * 4);
    data.set([1, 1 - 0.4 / 255, 1, 1], (0 * 6 + 5) * 4);
    for (const by of ['top-left', 'bottom-right'] as const) {
      expect(trimBoxOfFloats(data, 6, 6, by, ALL)).toEqual({
        x: 2,
        y: 2,
        width: 1,
        height: 1,
      });
    }
  });

  test('more than half a level off still counts', () => {
    const data = floats(6, 6, [0, 0, 0, 0], [[2, 2]]);
    data.set([0, 0, 0, 0.6 / 255], (5 * 6 + 5) * 4);
    expect(trimBoxOfFloats(data, 6, 6, 'clear', ALL)).toEqual({
      x: 2,
      y: 2,
      width: 4,
      height: 4,
    });
    const white = floats(
      6,
      6,
      [1, 1, 1, 1],
      [[2, 2]],
      [1, 1, 1 - 0.6 / 255, 1],
    );
    expect(trimBoxOfFloats(white, 6, 6, 'top-left', ALL)).toEqual({
      x: 2,
      y: 2,
      width: 1,
      height: 1,
    });
  });

  test('clear is clear whatever color it hides', () => {
    const data = floats(6, 6, [0, 0, 0, 0], [[3, 1]]);
    data.set([0.7, 0.1, 0.2, 0], 0);
    data.set([0.2, 0.9, 0.2, 1e-7], (5 * 6 + 5) * 4);
    expect(trimBoxOfFloats(data, 6, 6, 'top-left', ALL)).toEqual({
      x: 3,
      y: 1,
      width: 1,
      height: 1,
    });
  });
});
