import { describe, expect, it } from 'vitest';

import {
  closeness,
  closest,
  LOOK_NUMBERS,
  lookSizes,
  packLook,
} from '../../src/looks/closeness';
import { readPieces } from '../../src/looks/pieces';

/** A SentencePiece model of these pieces, the first the sooner merged. */
function model(pieces: readonly (readonly [string, number])[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const out: number[] = [];
  for (const [n, [piece, type]] of pieces.entries()) {
    const text = [...encoder.encode(piece)];
    const score = new Uint8Array(Float32Array.of(-n).buffer);
    const body = [10, text.length, ...text, 21, ...score, 24, type];
    out.push(10, body.length, ...body);
  }
  // What else such a file says is passed by.
  return Uint8Array.from([...out, 18, 2, 8, 1]).buffer;
}

const [NORMAL, CONTROL, BYTE] = [1, 3, 6];

describe('words as the model has them', () => {
  const pieces = readPieces(
    model([
      ['<pad>', CONTROL],
      ['<eos>', CONTROL],
      ['<0xC3>', BYTE],
      ['<0xA9>', BYTE],
      ['▁cat', NORMAL],
      ['at', NORMAL],
      ['▁c', NORMAL],
      ['a', NORMAL],
      ['c', NORMAL],
      ['t', NORMAL],
      ['▁', NORMAL],
      ['가', NORMAL],
    ]),
  );

  it('are merged the soonest first, ended and filled up', () => {
    // a + t, then ▁ + c, then the two: a space is part of a word.
    expect(pieces.of('a cat', 6)).toEqual([7, 4, 1, 0, 0, 0]);
    expect(pieces.of('CAT', 4)).toEqual([8, 5, 1, 0]);
  });

  it('spaces more than one, and round them, are one and none', () => {
    expect(pieces.of('  a \n cat ', 5)).toEqual(pieces.of('a cat', 5));
  });

  it('what there is no piece for is its bytes, and Hangul in letters is whole', () => {
    expect(pieces.of('é', 4)).toEqual([2, 3, 1, 0]);
    expect(pieces.of('가'.normalize('NFD'), 3)).toEqual([11, 1, 0]);
  });

  it('words too long end all the same', () => {
    expect(pieces.of('a a a a a a', 4)).toEqual([7, 10, 7, 1]);
  });

  it('a file that is none is said to be none', () => {
    expect(() => readPieces(new ArrayBuffer(0))).toThrow('SentencePiece');
    // Cut short, it ends too.
    const cut = model([['▁cat', NORMAL]]).slice(0, 1);
    expect(() => readPieces(cut)).toThrow('SentencePiece');
  });
});

describe('how close photos are to words', () => {
  const axis = (...at: [number, number][]) => {
    const numbers = new Float32Array(LOOK_NUMBERS);
    for (const [i, value] of at) numbers[i] = value;
    return numbers;
  };

  it('is how much they point the same way, whatever their size', () => {
    const looks = new Int8Array(3 * LOOK_NUMBERS);
    looks.set(packLook(axis([0, 9])), 0);
    looks.set(packLook(axis([0, 0.1], [1, 0.1])), LOOK_NUMBERS);
    looks.set(packLook(axis([0, -3])), 2 * LOOK_NUMBERS);
    const sizes = lookSizes(looks);
    const close = new Float32Array(3);
    closeness(axis([0, 2]), looks, sizes, close);
    expect(close[0]).toBeCloseTo(1, 5);
    expect(close[1]).toBeCloseTo(Math.SQRT1_2, 3);
    expect(close[2]).toBeCloseTo(-1, 5);
    // A part at a time is the same.
    const parts = new Float32Array(3);
    closeness(axis([0, 2]), looks, sizes, parts, 0, 1);
    closeness(axis([0, 2]), looks, sizes, parts, 1, 3);
    expect(parts).toEqual(close);
  });

  it('the closest come first, and what is far is left out', () => {
    expect(closest(Float32Array.of(0.05, 0.1, 0.02, 0.09))).toEqual([1, 3]);
    expect(closest(Float32Array.of(0.02, 0.04))).toEqual([]);
    expect(closest(Float32Array.of(0.1, 0.11, 0.1), 2)).toEqual([1, 0]);
  });
});
