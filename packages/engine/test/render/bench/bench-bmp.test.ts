import { describe, expect, it } from 'vitest';

import { bmpOf } from '../../../src/render/bench/bench-bmp';

/*
 * The benches' picture assets are 32-bit BMP files, made without waiting
 * for an encoder: the header a decoder reads, and the pixels in it.
 */

const u32 = (bytes: Uint8Array, at: number) =>
  new DataView(bytes.buffer, bytes.byteOffset).getUint32(at, true);
const i32 = (bytes: Uint8Array, at: number) =>
  new DataView(bytes.buffer, bytes.byteOffset).getInt32(at, true);

describe('a BMP of RGBA bytes', () => {
  const width = 3;
  const height = 2;
  const rgba = Uint8Array.from({ length: width * height * 4 }, (_, i) => i * 7);
  const file = bmpOf(width, height, rgba);

  it('has the file header and a V4 header with alpha in its bit fields', () => {
    expect(String.fromCharCode(file[0], file[1])).toBe('BM');
    expect(u32(file, 2)).toBe(file.length);
    expect(u32(file, 10)).toBe(14 + 108);
    expect(u32(file, 14)).toBe(108);
    expect(i32(file, 18)).toBe(width);
    // Top-down rows: a negative height.
    expect(i32(file, 22)).toBe(-height);
    expect(new DataView(file.buffer).getUint16(28, true)).toBe(32);
    // BI_BITFIELDS, and red, green, blue and alpha's masks.
    expect(u32(file, 30)).toBe(3);
    expect(u32(file, 54)).toBe(0x00ff0000);
    expect(u32(file, 58)).toBe(0x0000ff00);
    expect(u32(file, 62)).toBe(0x000000ff);
    expect(u32(file, 66)).toBe(0xff000000);
    expect(file.length).toBe(14 + 108 + width * height * 4);
  });

  it('holds each pixel as blue, green, red, alpha, row by row from the top', () => {
    for (let p = 0; p < width * height; p++) {
      const at = 14 + 108 + p * 4;
      expect([...file.subarray(at, at + 4)]).toEqual([
        rgba[p * 4 + 2],
        rgba[p * 4 + 1],
        rgba[p * 4],
        rgba[p * 4 + 3],
      ]);
    }
  });
});
