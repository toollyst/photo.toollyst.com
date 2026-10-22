import { describe, expect, test } from 'vitest';

import { qualityOf } from '../src/check/quality';

const SIZE = 128;

/**
 * Gray on the left, blue on the right, the edge at x 64 with a light rim
 * `rim` levels over its sides (a photo may have one already: a lit edge).
 */
function picture(rim: number) {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      let [r, g, b] = x < 64 ? [90, 90, 90] : [70, 130, 200];
      if (x === 63 || x === 64) {
        r += rim;
        g += rim;
        b += rim;
      }
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width: SIZE, height: SIZE, data };
}

const haloOf = (rim: number, photo = picture(60)) =>
  Math.max(0, ...qualityOf(picture(rim), photo).halo.map((h) => h.amount));

describe('halo, steady under small changes (RT-26)', () => {
  test('a rim grown a level at a time is said a little more each time', () => {
    const said = Array.from({ length: 41 }, (_, k) => haloOf(60 + k));
    for (let k = 1; k < said.length; k++) {
      expect(Math.abs(said[k] - said[k - 1])).toBeLessThanOrEqual(4);
    }
    // The photo's own rim is not the layers'; grown far, it is said.
    expect(said[0]).toBe(0);
    expect(said[40]).toBeGreaterThan(0);
  });

  test('a halo the layers made is still found', () => {
    expect(haloOf(140, picture(0))).toBeGreaterThan(10);
  });
});
