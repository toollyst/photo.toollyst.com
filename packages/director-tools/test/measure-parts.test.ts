import { describe, expect, test } from 'vitest';

import { maskBox, sortFloats } from '../src/check/scales';
import { shareOf } from '../src/check/tells';

describe('sorting floats by their bits', () => {
  test('puts every NaN last, of either sign, as comparing does', () => {
    const negativeNaN = new Float32Array(
      new Uint32Array([0xffc00001]).buffer,
    )[0];
    for (const length of [4096, 9000]) {
      const list = Float32Array.from({ length }, (_, i) =>
        i % 11 === 0
          ? i % 2
            ? Number.NaN
            : negativeNaN
          : Math.sin(i) * 10 ** ((i % 7) - 3),
      );
      // The bits say so: one of them is a NaN with its sign bit set.
      expect(
        new Uint32Array(list.buffer).some(
          (bits) => bits >>> 31 && (bits & 0x7fffffff) > 0x7f800000,
        ),
      ).toBe(true);
      const sorted = sortFloats(Float32Array.from(list));
      const compared = list.sort();
      expect([...sorted].every((v, i) => Object.is(v, compared[i]))).toBe(true);
    }
  });
});

describe('a share of the picture', () => {
  test('is to a hundredth, and some is never none', () => {
    expect(shareOf(0)).toBe(0);
    expect(shareOf(0.001)).toBe(0.01);
    expect(shareOf(0.004)).toBe(0.01);
    expect(shareOf(0.316)).toBe(0.32);
    expect(shareOf(1)).toBe(1);
  });
});

describe('the box round a mask', () => {
  test('is the least box of its pixels over 127, however the mask lies in its buffer', () => {
    let state = 11;
    const random = () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state / 0x7fffffff;
    };
    /** The box by looking at every pixel. */
    const plainly = (mask: Uint8Array, width: number) => {
      let [x0, y0, x1, y1] = [width, mask.length, -1, -1];
      mask.forEach((v, p) => {
        if (v <= 127) return;
        const x = p % width;
        const y = Math.floor(p / width);
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      });
      return x1 < 0
        ? null
        : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
    };
    for (const [width, height] of [
      [37, 23],
      [64, 64],
      [5, 3],
      [1, 1],
    ]) {
      for (const offset of [0, 1, 4, 7]) {
        for (let trial = 0; trial < 20; trial++) {
          const buffer = new Uint8Array(offset + width * height + 3);
          const mask = buffer.subarray(offset, offset + width * height);
          const many = Math.floor(random() * 4);
          for (let i = 0; i < many; i++) {
            mask[Math.floor(random() * mask.length)] =
              random() < 0.8 ? 255 : 127;
          }
          expect(maskBox(mask, width, height)).toEqual(plainly(mask, width));
        }
      }
    }
  });
});
