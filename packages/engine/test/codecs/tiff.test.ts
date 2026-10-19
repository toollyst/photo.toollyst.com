import { describe, expect, it } from 'vitest';

import {
  decodeTiff,
  encodeTiff,
  lzwDecode,
  lzwEncode,
} from '../../src/codecs/tiff';

function picture(width: number, height: number, alpha: boolean) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const x = p % width;
    const y = Math.floor(p / width);
    data.set(
      [
        (x * 7) & 255,
        (y * 13) & 255,
        (x * y) & 255,
        alpha ? (x + y) & 255 : 255,
      ],
      p * 4,
    );
  }
  return { data, width, height };
}

/** A big-endian TIFF by hand: 16-bit gray, one strip, PackBits or not. */
function grayTiff16(values: number[], width: number, packed: boolean) {
  const raw = new Uint8Array(values.length * 2);
  values.forEach((v, i) => {
    raw[i * 2] = v >> 8;
    raw[i * 2 + 1] = v & 255;
  });
  // PackBits: one literal run of all the bytes (≤ 128 here).
  const body = packed ? Uint8Array.from([raw.length - 1, ...raw]) : raw;
  const entries: [number, number, number][] = [
    [256, 3, width],
    [257, 3, values.length / width],
    [258, 3, 16],
    [259, 3, packed ? 32773 : 1],
    [262, 3, 1],
    [273, 4, 8],
    [277, 3, 1],
    [279, 4, body.length],
  ];
  const directory = 8 + body.length + (body.length & 1);
  const out = new Uint8Array(directory + 2 + entries.length * 12 + 4);
  const view = new DataView(out.buffer);
  out.set([0x4d, 0x4d, 0, 42]);
  view.setUint32(4, directory);
  out.set(body, 8);
  view.setUint16(directory, entries.length);
  entries.forEach(([tag, type, value], k) => {
    const at = directory + 2 + k * 12;
    view.setUint16(at, tag);
    view.setUint16(at + 2, type);
    view.setUint32(at + 4, 1);
    if (type === 3) view.setUint16(at + 8, value);
    else view.setUint32(at + 8, value);
  });
  return out;
}

const through = async (bytes: Uint8Array, stream: GenericTransformStream) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart]).stream().pipeThrough(stream),
    ).arrayBuffer(),
  );

const inflate = (bytes: Uint8Array) =>
  through(bytes, new DecompressionStream('deflate'));

describe('TIFF', () => {
  it('LZW round-trips data long enough to fill and clear its table', () => {
    let seed = 3;
    const input = Uint8Array.from({ length: 60000 }, (_, i) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return i % 3 ? (seed >> 16) & 15 : i & 255;
    });
    const packed = lzwEncode(input);
    expect(packed.length).toBeLessThan(input.length);
    expect(lzwDecode(packed, input.length)).toEqual(input);
    expect(lzwDecode(lzwEncode(new Uint8Array(0)))).toEqual(new Uint8Array(0));
  });

  it('writes RGB and RGBA that read back exactly', async () => {
    for (const alpha of [false, true]) {
      const image = picture(301, 77, alpha);
      const file = encodeTiff(image, 300);
      const read = await decodeTiff(file);
      expect([read.width, read.height]).toEqual([301, 77]);
      expect(read.data).toEqual(image.data);
    }
    // Big pictures each way: room beside the other suites.
  }, 30_000);

  it('reads big-endian 16-bit gray, plain and PackBits', async () => {
    const values = [0, 0x1234, 0x8000, 0xffff, 0x4000, 0x0100];
    for (const packed of [false, true]) {
      const read = await decodeTiff(grayTiff16(values, 3, packed));
      expect([read.width, read.height]).toEqual([3, 2]);
      expect(Array.from(read.data.filter((_, i) => i % 4 === 0))).toEqual([
        0, 0x12, 0x80, 0xff, 0x40, 0x01,
      ]);
    }
  });

  it('reads Deflate through the inflate given, and says what it can’t read', async () => {
    const tiff = grayTiff16([1, 2, 3, 4], 2, false);
    // The same file with its one strip deflated.
    const raw = tiff.subarray(8, 16);
    const zipped = await through(raw, new CompressionStream('deflate'));
    const file = new Uint8Array(tiff.length + zipped.length);
    file.set(tiff);
    file.set(zipped, tiff.length);
    const view = new DataView(file.buffer);
    const directory = view.getUint32(4);
    for (let k = 0; k < 8; k++) {
      const at = directory + 2 + k * 12;
      const tag = view.getUint16(at);
      if (tag === 259) view.setUint16(at + 8, 8);
      if (tag === 273) view.setUint32(at + 8, tiff.length);
      if (tag === 279) view.setUint32(at + 8, zipped.length);
    }
    const read = await decodeTiff(file, inflate);
    expect(read.width).toBe(2);
    await expect(decodeTiff(file)).rejects.toThrow('Deflate');
    await expect(decodeTiff(Uint8Array.of(1, 2, 3, 4))).rejects.toThrow(
      'Not a TIFF',
    );
  });
});
