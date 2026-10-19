import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { crc32, heicPhoto, makePng, solidPhoto } from '../src';

/** A PNG's chunks: type and data, with each one's CRC checked. */
function chunksOf(png: Buffer) {
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks: { type: string; data: Buffer }[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const body = png.subarray(at + 4, at + 8 + length);
    expect(png.readUInt32BE(at + 8 + length)).toBe(crc32(body));
    chunks.push({
      type: body.subarray(0, 4).toString('ascii'),
      data: body.subarray(4),
    });
    at += 12 + length;
  }
  return chunks;
}

describe('test images', () => {
  it('compute the CRC PNG uses', () => {
    expect(crc32(Buffer.from('IEND', 'ascii'))).toBe(0xae426082);
  });

  it('make a PNG of the size and color asked, every chunk checked', () => {
    const chunks = chunksOf(solidPhoto('red.png', 3, 2, [200, 10, 20]).buffer);
    expect(chunks.map((chunk) => chunk.type)).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect(chunks[0].data.readUInt32BE(0)).toBe(3);
    expect(chunks[0].data.readUInt32BE(4)).toBe(2);
    const pixels = inflateSync(chunks[1].data);
    // Each row: a filter byte, then RGB.
    expect(pixels.length).toBe(2 * (1 + 3 * 3));
    expect([...pixels.subarray(1, 4)]).toEqual([200, 10, 20]);
  });

  it('paint a white stripe unless asked not to', () => {
    const striped = inflateSync(chunksOf(makePng(40, 40))[1].data);
    expect(striped.includes(255)).toBe(true);
    const plain = inflateSync(
      chunksOf(makePng(40, 40, { stripe: false }))[1].data,
    );
    expect(plain.includes(255)).toBe(false);
  });

  it('make a HEIC header with its brand', () => {
    const { buffer, mimeType } = heicPhoto();
    expect(mimeType).toBe('image/heic');
    expect(buffer.subarray(4, 12).toString('ascii')).toBe('ftypheic');
  });
});
