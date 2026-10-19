import { deflateSync, inflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { crc32, encodeApng, pngChunks } from '../../src/codecs/apng';

/** A PNG of one color, `width` × `height`, RGBA, made here. */
function png(width: number, height: number, rgba: number[]): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++)
      raw.set(rgba, y * (1 + width * 4) + 1 + x * 4);
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(
      [...type].map((c) => c.charCodeAt(0)),
      4,
    );
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', new Uint8Array(deflateSync(raw))),
    chunk('IEND', new Uint8Array()),
  ];
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

describe('APNG', () => {
  it('checks chunks as PNG does', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082);
  });

  it('puts frames in order with their delays and the loop, the first as IDAT', () => {
    const bytes = encodeApng(
      [
        { png: png(3, 2, [255, 0, 0, 255]), delay: 250 },
        { png: png(3, 2, [0, 0, 255, 128]), delay: 40 },
      ],
      2,
    );
    const chunks = pngChunks(bytes);
    expect(chunks.map((chunk) => chunk.type)).toEqual([
      'IHDR',
      'acTL',
      'fcTL',
      'IDAT',
      'fcTL',
      'fdAT',
      'IEND',
    ]);
    const u32 = (data: Uint8Array, at: number) =>
      new DataView(data.buffer, data.byteOffset).getUint32(at);
    const u16 = (data: Uint8Array, at: number) =>
      new DataView(data.buffer, data.byteOffset).getUint16(at);
    expect([u32(chunks[1].data, 0), u32(chunks[1].data, 4)]).toEqual([2, 2]);
    // Sequence numbers run across fcTL and fdAT: 0, 1, 2.
    expect(u32(chunks[2].data, 0)).toBe(0);
    expect(u32(chunks[4].data, 0)).toBe(1);
    expect(u32(chunks[5].data, 0)).toBe(2);
    expect([u16(chunks[2].data, 20), u16(chunks[2].data, 22)]).toEqual([
      250, 1000,
    ]);
    expect(u16(chunks[4].data, 20)).toBe(40);
    // The second frame's pixels, unwrapped: blue, half see-through.
    const raw = inflateSync(chunks[5].data.subarray(4));
    expect([...raw.subarray(1, 5)]).toEqual([0, 0, 255, 128]);
    // Every chunk's CRC holds.
    let at = 8;
    const view = new DataView(bytes.buffer);
    while (at < bytes.length) {
      const length = view.getUint32(at);
      expect(view.getUint32(at + 8 + length)).toBe(
        crc32(bytes.subarray(at + 4, at + 8 + length)),
      );
      at += 12 + length;
    }
  });

  it('refuses frames of another size', () => {
    expect(() =>
      encodeApng(
        [
          { png: png(3, 2, [0, 0, 0, 255]), delay: 100 },
          { png: png(2, 2, [0, 0, 0, 255]), delay: 100 },
        ],
        0,
      ),
    ).toThrow(/size/);
  });
});
