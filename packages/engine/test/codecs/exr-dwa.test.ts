import { describe, expect, it } from 'vitest';
import { halfOf } from '../../src/codecs/exr';
import { uncompressBlock } from '../../src/codecs/exr-blocks';
import { dwaToLinear } from '../../src/codecs/exr-dwa';
import { decodeExr } from '../../src/codecs/exr-read';
import {
  DWAA,
  DWAB,
  type DwaOptions,
  exrPart,
  halfValueOf,
  type Plane,
} from './exr-files';

/*
 * OpenEXR's DWAA and DWAB (docs/high-bit-pipeline.md, P2): lossy DCT for
 * the colors, run-length for alpha, zip for the rest. Files made here by
 * OpenEXR's DwaCompressor's steps (`exr-files.ts`), read back: the lossy
 * colors near what went in (OpenEXR's own quantizer is stricter: it keeps
 * every coefficient within its error, here each is rounded to a half), the
 * rest exactly. The reader was checked against OpenEXR 3.5's own (its
 * Python bindings writing and reading the same pictures): every sample
 * the same half but 1 or 2 of 2745 to 12000 a file, by 3 half steps at
 * most, from rounding in its 32-bit arithmetic.
 */

/** Smooth light with detail: a ramp past 1, waves, and below 0 at one edge. */
const light = (x: number, y: number, c: number) =>
  (x / 40) * (1 + c) +
  0.3 * Math.sin(x * 0.4 + y * 0.25 + c) +
  0.1 * Math.cos(y * 0.9 - c) -
  (x === 0 ? 0.05 : 0);

const rgb = (type: 1 | 2, prefix = ''): Plane[] =>
  ['R', 'G', 'B'].map((name, c) => ({
    name: prefix + name,
    type,
    value: (x: number, y: number) => light(x, y, c),
  }));

/** What a half holds of `value`. */
const asHalf = (value: number) => halfValueOf(halfOf(value));

/** The largest error of the picture's colors (and gray) from the planes', relative past 1. */
function worstColor(
  read: Awaited<ReturnType<typeof decodeExr>>,
  meant: (x: number, y: number, c: number) => number,
  channels = 3,
) {
  let worst = 0;
  for (let y = 0; y < read.height; y++) {
    for (let x = 0; x < read.width; x++) {
      for (let c = 0; c < channels; c++) {
        const want = asHalf(meant(x, y, c));
        const got = read.data[(y * read.width + x) * 4 + c];
        worst = Math.max(
          worst,
          Math.abs(got - want) / Math.max(1, Math.abs(want)),
        );
      }
    }
  }
  return worst;
}

const file = (
  planes: Plane[],
  width: number,
  height: number,
  compression: number,
  dwa?: DwaOptions,
  tiles?: { width: number; height: number },
) => exrPart({ planes, width, height, compression, dwa, tiles });

describe('reading DWAA and DWAB', () => {
  for (const [compression, name] of [
    [DWAA, 'DWAA'],
    [DWAB, 'DWAB'],
  ] as const) {
    for (const type of [1, 2] as const) {
      it(`reads ${name}’s lossy colors near what went in, squares cut at the edges (${type === 1 ? 'half' : 'float'})`, async () => {
        // 61 × 300: squares cut on the right and below, DWAB's 256 lines and the rest.
        const read = await decodeExr(file(rgb(type), 61, 300, compression));
        expect([read.width, read.height]).toEqual([61, 300]);
        expect(read.linear).toBe(true);
        expect(worstColor(read, light)).toBeLessThan(0.02);
        // Light past 1 and below 0 come through.
        expect(read.data[(10 * 61 + 60) * 4 + 2]).toBeGreaterThan(4);
        expect(read.data[(3 * 61 + 0) * 4]).toBeLessThan(0.2);
      });
    }
  }

  it('reads AC zipped as well as Huffman coded, and a version 0 or 1 block by the legacy names', async () => {
    for (const dwa of [
      { ac: 'deflate' },
      { version: 1 },
      { version: 0, ac: 'deflate' },
    ] as DwaOptions[]) {
      const read = await decodeExr(file(rgb(1), 33, 40, DWAA, dwa));
      expect(worstColor(read, light)).toBeLessThan(0.02);
    }
  });

  it('keeps alpha (run-length) and every other channel (zipped) exactly', async () => {
    const alpha = (x: number, y: number) => 0.25 + ((x * 3 + y) % 7) / 8;
    const planes: Plane[] = [
      ...rgb(1),
      { name: 'A', type: 1, value: alpha },
      { name: 'Z', type: 2, value: (x, y) => x * 1000 + y + 0.5 },
      { name: 'id', type: 0, value: (x, y) => x * 7 + y },
    ];
    const width = 37;
    const height = 50;
    const bytes = file(planes, width, height, DWAA);
    const read = await decodeExr(bytes);
    for (let p = 0; p < width * height; p++) {
      const x = p % width;
      const y = Math.floor(p / width);
      expect(read.data[p * 4 + 3]).toBe(asHalf(alpha(x, y)));
    }
    // The other channels, block by block as the file holds them.
    const block = await rawFirstBlock(planes, width, height);
    const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
    // Sorted: A, B, G, R, Z, id; Z after the four halves.
    const zAt = 4 * 2 * width;
    const idAt = zAt + 4 * width;
    const lineBytes = idAt + 4 * width;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < width; x++) {
        expect(view.getFloat32(y * lineBytes + zAt + x * 4, true)).toBe(
          Math.fround(x * 1000 + y + 0.5),
        );
        expect(view.getUint32(y * lineBytes + idAt + x * 4, true)).toBe(
          x * 7 + y,
        );
      }
    }
  });

  it('reads a named layer’s R, G and B together, and gray alone', async () => {
    const layered = await decodeExr(
      file([...rgb(1, 'beauty.'), ...rgb(1, 'spec.')], 24, 20, DWAB),
    );
    expect(worstColor(layered, light)).toBeLessThan(0.02);
    const gray = await decodeExr(
      file(
        [{ name: 'Y', type: 1, value: (x, y) => light(x, y, 0) }],
        24,
        20,
        DWAA,
      ),
    );
    expect(worstColor(gray, light, 1)).toBeLessThan(0.02);
  });

  it('reads a perceptually linear channel without the curve, and tiles', async () => {
    const linear = await decodeExr(
      file(
        [{ name: 'Y', type: 1, linear: true, value: (x, y) => light(x, y, 0) }],
        24,
        20,
        DWAA,
      ),
    );
    expect(worstColor(linear, light, 1)).toBeLessThan(0.02);
    const tiled = await decodeExr(
      file(rgb(1), 40, 30, DWAA, {}, { width: 16, height: 16 }),
    );
    expect(worstColor(tiled, light)).toBeLessThan(0.02);
  });

  it('makes a flat square of one value as it went in, through the curve both ways', async () => {
    const read = await decodeExr(
      file([{ name: 'Y', type: 1, value: () => 0.18 }], 16, 16, DWAA),
    );
    for (let p = 0; p < 256; p++) {
      expect(Math.abs(read.data[p * 4] - asHalf(0.18))).toBeLessThan(2e-4);
    }
  });

  it('turns the encoded values back to light as OpenEXR’s table does', () => {
    const table = dwaToLinear();
    // Entries of OpenEXR's dwaCompressorToLinear (dwaLookups.h).
    expect(table[0]).toBe(0);
    expect(table[halfOf(1)]).toBe(halfOf(1));
    expect(table[halfOf(0.5)]).toBe(halfOf(0.5 ** 2.2));
    expect(table[halfOf(-0.5)]).toBe(halfOf(-(0.5 ** 2.2)));
    // Above 1, (e^2.2)^(x − 1).
    expect(halfValueOf(table[halfOf(2)])).toBeCloseTo(Math.exp(2.2), 1);
    // Infinity and NaN go to 0.
    expect(table[0x7c00]).toBe(0);
    expect(table[0x7e00]).toBe(0);
  });

  it('says a damaged block is damaged', async () => {
    const block = {
      width: 8,
      lines: 8,
      channels: [{ type: 1, size: 2, linear: false, name: 'Y' }],
    };
    const short = new Uint8Array(40);
    await expect(
      uncompressBlock(DWAA, short, block, 128, async (bytes) => bytes),
    ).rejects.toThrow('DWA');
    const newer = new Uint8Array(100);
    newer[0] = 3;
    await expect(
      uncompressBlock(DWAA, newer, block, 128, async (bytes) => bytes),
    ).rejects.toThrow('newer');
  });
});

/** The first block of a DWAA file of `planes`, uncompressed by the reader. */
async function rawFirstBlock(planes: Plane[], width: number, height: number) {
  const bytes = file(planes, width, height, DWAA);
  const view = new DataView(bytes.buffer);
  // The offset table follows the header; its first entry is the first block.
  let at = 8;
  while (bytes[at] !== 0) {
    while (bytes[at] !== 0) at++;
    at++;
    while (bytes[at] !== 0) at++;
    at++;
    at += 4 + view.getInt32(at, true);
  }
  at++;
  const first = Number(view.getBigUint64(at, true));
  const size = view.getInt32(first + 4, true);
  const sorted = [...planes].sort((a, b) => (a.name < b.name ? -1 : 1));
  const channels = sorted.map((p) => ({
    type: p.type,
    size: p.type === 1 ? 2 : 4,
    linear: Boolean(p.linear),
    name: p.name,
  }));
  const lineBytes = channels.reduce((n, c) => n + c.size * width, 0);
  const { inflateSync } = await import('node:zlib');
  return uncompressBlock(
    DWAA,
    bytes.subarray(first + 8, first + 8 + size),
    { width, lines: 32, channels },
    lineBytes * 32,
    async (piece) => new Uint8Array(inflateSync(piece)),
  );
}
