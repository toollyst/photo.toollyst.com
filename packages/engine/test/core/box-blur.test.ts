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

const sameBits = (a: Float32Array | Uint8ClampedArray, b: typeof a) =>
  a.length === b.length &&
  new Uint8Array(a.buffer, a.byteOffset, a.byteLength).every(
    (v, i) => v === new Uint8Array(b.buffer, b.byteOffset, b.byteLength)[i],
  );

describe('a box blur in pieces', () => {
  test('is the whole blur to the bit, in any rows and columns', () => {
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

  test('the box mean is as before: a pass across, then down', () => {
    const next = random(5);
    const data = Float32Array.from({ length: 40 * 30 }, () => next());
    const whole = data.slice();
    boxMean(whole, 40, 30, 3);
    const buffer = new Float32Array(data.length);
    boxAcross(data, buffer, 40, 3, 1, 0, 30);
    boxDownColumns(buffer, data, 40, 30, 3, 1, 0, 40);
    expect(sameBits(data, whole)).toBe(true);
  });
});
