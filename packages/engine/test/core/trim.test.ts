import { describe, expect, test } from 'vitest';

import { trimBox } from '../../src/core/trim';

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
