import { describe, expect, test } from 'vitest';

import {
  boxAcross,
  boxBlur,
  boxDownColumns,
  boxMean,
  boxRadii,
} from '../../src/core/box-blur';

/** The same numbers every run. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cuts 0–`n` into pieces at `at` (each kept within 0–n), in order. */
const pieces = (n: number, at: number[]) => {
  const cuts = [0, ...at.filter((c) => c > 0 && c < n), n];
  return cuts.slice(1).map((end, i) => [cuts[i], end] as const);
};

/** `boxBlur` done pass by pass, each pass in the pieces given. */
function blurInPieces(
  data: Float32Array | Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
  channels: number,
  rows: number[],
  columns: number[],
) {
  const buffer =
    data instanceof Float32Array
      ? new Float32Array(data.length)
      : new Uint8ClampedArray(data.length);
  for (const r of boxRadii(sigma)) {
    for (const [from, to] of pieces(height, rows)) {
      boxAcross(data, buffer, width, r, channels, from, to);
    }
    for (const [from, to] of pieces(width, columns)) {
      boxDownColumns(buffer, data, width, height, r, channels, from, to);
    }
  }
}

/**
 * The box blur as it was before its passes took a range of rows or of
 * columns (8b4ba234), kept here as it was: what `boxBlur` and `boxMean`
 * must still give to the bit.
 */
const before = (() => {
  type Values = Uint8ClampedArray | Float32Array;
  function boxPass(
    from: Values,
    to: Values,
    width: number,
    height: number,
    radius: number,
    horizontal: boolean,
    channels: number,
  ) {
    const scale = 1 / (radius * 2 + 1);
    if (!horizontal) {
      const span = width * channels;
      const sums = new Float64Array(span);
      for (let at = 0; at < span; at++) sums[at] = from[at] * (radius + 1);
      const inside = Math.min(radius, height - 1);
      for (let i = 1; i <= inside; i++) {
        const next = i * span;
        for (let at = 0; at < span; at++) sums[at] += from[next + at];
      }
      if (radius > inside) {
        const last = (height - 1) * span;
        const times = radius - inside;
        for (let at = 0; at < span; at++) sums[at] += from[last + at] * times;
      }
      for (let i = 0; i < height; i++) {
        const out = i * span;
        const add = Math.min(i + radius + 1, height - 1) * span;
        const drop = Math.max(i - radius, 0) * span;
        for (let at = 0; at < span; at++) {
          to[out + at] = sums[at] * scale;
          sums[at] += from[add + at] - from[drop + at];
        }
      }
      return;
    }
    for (let line = 0; line < height; line++) {
      const start = line * width * channels;
      for (let channel = 0; channel < channels; channel++) {
        const base = start + channel;
        let sum = from[base] * (radius + 1);
        const inside = Math.min(radius, width - 1);
        for (let i = 1; i <= inside; i++) sum += from[base + i * channels];
        sum += from[base + (width - 1) * channels] * (radius - inside);
        for (let i = 0; i < width; i++) {
          to[base + i * channels] = sum * scale;
          const add = Math.min(i + radius + 1, width - 1);
          const drop = Math.max(i - radius, 0);
          sum += from[base + add * channels] - from[base + drop * channels];
        }
      }
    }
  }
  return {
    boxBlur(
      data: Values,
      width: number,
      height: number,
      sigma: number,
      channels: number,
    ) {
      if (sigma < 0.3) return;
      const buffer =
        data instanceof Float32Array
          ? new Float32Array(data.length)
          : new Uint8ClampedArray(data.length);
      for (const r of boxRadii(sigma)) {
        boxPass(data, buffer, width, height, r, true, channels);
        boxPass(buffer, data, width, height, r, false, channels);
      }
    },
    boxMean(data: Float32Array, width: number, height: number, radius: number) {
      if (radius < 1) return;
      const buffer = new Float32Array(data.length);
      boxPass(data, buffer, width, height, radius, true, 1);
      boxPass(buffer, data, width, height, radius, false, 1);
    },
  };
})();

const sameBits = (a: Float32Array | Uint8ClampedArray, b: typeof a) =>
  a.length === b.length &&
  new Uint8Array(a.buffer, a.byteOffset, a.byteLength).every(
    (v, i) => v === new Uint8Array(b.buffer, b.byteOffset, b.byteLength)[i],
  );

describe('a box blur in pieces', () => {
  test('is the whole blur to the bit, in any rows and columns, and the whole blur the one before', () => {
    const next = random(3);
    for (const [width, height] of [
      [37, 23],
      [5, 61],
      [64, 2],
      [1, 9],
    ]) {
      for (const channels of [1, 4]) {
        for (const sigma of [0.8, 2, 7.5]) {
          const floats = Float32Array.from(
            { length: width * height * channels },
            () => (next() - 0.3) * 10 ** (next() * 4 - 2),
          );
          const bytes = Uint8ClampedArray.from(
            { length: width * height * channels },
            () => next() * 256,
          );
          for (const original of [floats, bytes]) {
            const whole = original.slice();
            boxBlur(whole, width, height, sigma, channels);
            const was = original.slice();
            before.boxBlur(was, width, height, sigma, channels);
            expect(sameBits(whole, was)).toBe(true);
            for (const [rows, columns] of [
              [[], []],
              // Pieces one row or one column wide, and at the edges.
              [
                [1, 2, height - 1],
                [1, 2, width - 1],
              ],
              [
                [Math.floor(height / 3), Math.floor((2 * height) / 3)],
                [Math.floor(width / 7), Math.floor(width / 2)],
              ],
              [
                Array.from({ length: height }, (_, i) => i),
                Array.from({ length: width }, (_, i) => i),
              ],
            ]) {
              const cut = original.slice();
              blurInPieces(cut, width, height, sigma, channels, rows, columns);
              expect(sameBits(cut, whole)).toBe(true);
            }
          }
        }
      }
    }
  });

  test('the box mean is the one before, to the bit', () => {
    const next = random(5);
    for (const [width, height] of [
      [40, 30],
      [3, 50],
      [1, 7],
    ]) {
      for (const radius of [1, 3, 9, 60]) {
        const data = Float32Array.from({ length: width * height }, next);
        const was = data.slice();
        boxMean(data, width, height, radius);
        before.boxMean(was, width, height, radius);
        expect(sameBits(data, was)).toBe(true);
      }
    }
  });
});
