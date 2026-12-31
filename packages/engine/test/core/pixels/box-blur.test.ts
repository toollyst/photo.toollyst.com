import { describe, expect, it } from 'vitest';

import { boxBlur, boxBlurDrawn } from '../../../src/core/pixels/box-blur';

const WIDTH = 90;
const HEIGHT = 64;

/** Colors and alphas that differ at every pixel of a box; clear round it. */
function drawn(x: number, y: number, width: number, height: number) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      const at = (row * WIDTH + column) * 4;
      data[at] = (column * 37) % 256;
      data[at + 1] = (row * 53) % 256;
      data[at + 2] = (column * row) % 256;
      data[at + 3] = 1 + ((column * 7 + row * 11) % 255);
    }
  }
  return data;
}

describe('a blur worked out only round what is drawn', () => {
  it.each([
    ['in the middle', 30, 20, 12, 9],
    ['one pixel', 44, 31, 1, 1],
    ['in the corner', 0, 0, 14, 6],
    ['in the far corner', 80, 58, 10, 6],
    ['across the width', 0, 25, WIDTH, 5],
    ['all of it', 0, 0, WIDTH, HEIGHT],
  ])('is the same: %s', (_name, x, y, width, height) => {
    for (const sigma of [0.2, 0.3, 1, 2.6, 4, 11]) {
      const whole = drawn(x, y, width, height);
      const part = drawn(x, y, width, height);
      boxBlur(whole, WIDTH, HEIGHT, sigma);
      boxBlurDrawn(part, WIDTH, HEIGHT, sigma);
      expect(part.every((value, at) => value === whole[at])).toBe(true);
    }
  });

  it('says what it changed, and that nothing is drawn', () => {
    const data = drawn(30, 20, 12, 9);
    const box = boxBlurDrawn(data, WIDTH, HEIGHT, 1);
    expect(box).toEqual({ x: 28, y: 18, width: 16, height: 13 });
    for (let at = 0; at < WIDTH * HEIGHT; at++) {
      const x = at % WIDTH;
      const y = Math.floor(at / WIDTH);
      if (x < 28 || x >= 44 || y < 18 || y >= 31) {
        expect(data[at * 4 + 3]).toBe(0);
      }
    }
    const clear = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
    expect(boxBlurDrawn(clear, WIDTH, HEIGHT, 3)).toBeNull();
  });
});
