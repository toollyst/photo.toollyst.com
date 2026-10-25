import { describe, expect, it } from 'vitest';

import { pictureSize, pngBits } from '../../src';

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === 'string'
        ? Array.from(part, (letter) => letter.charCodeAt(0))
        : part,
    ),
  );

const le16 = (n: number) => [n & 0xff, n >> 8];
const be16 = (n: number) => [n >> 8, n & 0xff];
const le24 = (n: number) => [n & 0xff, (n >> 8) & 0xff, n >> 16];

describe('pictureSize', () => {
  it('reads a PNG’s header', () => {
    const png = bytes(
      [0x89],
      'PNG\r\n\x1a\n',
      [0, 0, 0, 13],
      'IHDR',
      [0, 0, 0x05, 0x00, 0, 0, 0x02, 0xd0],
    );
    expect(pictureSize(png)).toEqual({ width: 1280, height: 720 });
  });

  it('reads a GIF’s screen', () => {
    expect(pictureSize(bytes('GIF89a', le16(300), le16(200)))).toEqual({
      width: 300,
      height: 200,
    });
  });

  it('reads a JPEG’s frame past the segments before it', () => {
    const jpeg = bytes(
      [0xff, 0xd8],
      [0xff, 0xe0, ...be16(16)],
      'JFIF\0',
      Array(9).fill(0),
      [0xff, 0xc2, ...be16(17), 8, ...be16(480), ...be16(640)],
      Array(12).fill(0),
    );
    expect(pictureSize(jpeg)).toEqual({ width: 640, height: 480 });
  });

  it('reads the three kinds of WebP', () => {
    const riff = (chunk: string, rest: number[]) =>
      bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [0, 0, 0, 0], rest);
    expect(
      pictureSize(riff('VP8X', [0, 0, 0, 0, ...le24(1999), ...le24(999)])),
    ).toEqual({ width: 2000, height: 1000 });
    // 14 bits of width − 1, then 14 of height − 1.
    const bits = (400 - 1) | ((300 - 1) << 14);
    expect(
      pictureSize(
        riff('VP8L', [
          0x2f,
          bits & 0xff,
          (bits >> 8) & 0xff,
          (bits >> 16) & 0xff,
          (bits >>> 24) & 0xff,
          0,
          0,
          0,
          0,
          0,
        ]),
      ),
    ).toEqual({ width: 400, height: 300 });
    expect(
      pictureSize(
        riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(320), ...le16(240)]),
      ),
    ).toEqual({ width: 320, height: 240 });
  });

  it('knows nothing of other bytes', () => {
    expect(pictureSize(bytes('hello, world, this is text'))).toBeNull();
  });
});

describe('pngBits', () => {
  const header = (depth: number, type: number) =>
    bytes([0x89], 'PNG\r\n\x1a\n', [0, 0, 0, 13], 'IHDR', [
      0,
      0,
      0,
      4,
      0,
      0,
      0,
      4,
      depth,
      type,
      0,
      0,
      0,
    ]);

  it('reads the bits a sample from a PNG’s header, a palette’s as 8', () => {
    expect(pngBits(header(16, 2))).toBe(16);
    expect(pngBits(header(16, 6))).toBe(16);
    expect(pngBits(header(8, 6))).toBe(8);
    expect(pngBits(header(4, 3))).toBe(8);
    expect(pngBits(header(1, 0))).toBe(1);
    expect(pngBits(bytes('hello, world, this is text'))).toBeNull();
  });
});
