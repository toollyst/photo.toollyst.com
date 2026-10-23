import { describe, expect, it } from 'vitest';

import { decodeTiff, decodeTiffFloat, lzwEncode } from '../../src/codecs/tiff';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { deflate } from './png-file';

/*
 * TIFF files written by hand in the test: any byte order, bits, sample
 * format, predictor and compression, in strips or tiles.
 */

type Tiff = {
  little: boolean;
  width: number;
  height: number;
  samples: number;
  bits: number;
  float?: boolean;
  photometric: number;
  /** 1 none, 5 LZW, 8 Deflate, 32773 PackBits. */
  compression: number;
  /** 1 none, 2 horizontal, 3 floating point. */
  predictor?: number;
  tile?: number;
  extra?: number;
  icc?: Uint8Array;
  /** The sample at x, y, c (integers as stored, or floats). */
  sample: (x: number, y: number, c: number) => number;
};

const packBits = (bytes: Uint8Array) => {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i += 128) {
    const run = bytes.subarray(i, i + 128);
    out.push(run.length - 1, ...run);
  }
  return Uint8Array.from(out);
};

/** One row's bytes as the file holds them, its predictor applied. */
function rowBytes(spec: Tiff, values: number[]): Uint8Array {
  const { little, bits, samples, predictor = 1 } = spec;
  const bytesPer = bits / 8;
  const row = new Uint8Array(values.length * bytesPer);
  const view = new DataView(row.buffer);
  if (predictor === 3) {
    // Each value big-endian, split into byte planes, then differenced.
    const big = new DataView(new ArrayBuffer(values.length * 4));
    values.forEach((v, i) => {
      big.setFloat32(i * 4, v);
    });
    for (let k = 0; k < values.length; k++) {
      for (let b = 0; b < 4; b++) {
        row[b * values.length + k] = big.getUint8(k * 4 + b);
      }
    }
    for (let i = row.length - 1; i >= samples; i--) {
      row[i] = (row[i] - row[i - samples]) & 255;
    }
    return row;
  }
  const mask = bits === 16 ? 65535 : 255;
  values.forEach((v, i) => {
    const stored =
      predictor === 2 && i >= samples ? (v - values[i - samples]) & mask : v;
    if (spec.float) view.setFloat32(i * 4, stored, little);
    else if (bits === 16) view.setUint16(i * 2, stored, little);
    else row[i] = stored;
  });
  return row;
}

async function tiffFile(spec: Tiff): Promise<Uint8Array> {
  const { little, width, height, samples, bits, tile } = spec;
  const pieceWidth = tile ?? width;
  const pieceHeight = tile ?? Math.max(1, Math.ceil(height / 3));
  const across = Math.ceil(width / pieceWidth);
  const down = Math.ceil(height / pieceHeight);
  const pieces: Uint8Array[] = [];
  for (let py = 0; py < down; py++) {
    for (let px = 0; px < across; px++) {
      const rows: Uint8Array[] = [];
      const tall = tile ?? Math.min(pieceHeight, height - py * pieceHeight);
      for (let y = 0; y < tall; y++) {
        const values: number[] = [];
        for (let x = 0; x < pieceWidth; x++) {
          for (let c = 0; c < samples; c++) {
            const X = px * pieceWidth + x;
            const Y = py * pieceHeight + y;
            values.push(X < width && Y < height ? spec.sample(X, Y, c) : 0);
          }
        }
        rows.push(rowBytes(spec, values));
      }
      const raw = Uint8Array.from(rows.flatMap((r) => [...r]));
      pieces.push(
        spec.compression === 5
          ? lzwEncode(raw)
          : spec.compression === 8
            ? await deflate(raw)
            : spec.compression === 32773
              ? packBits(raw)
              : raw,
      );
    }
  }
  // [tag, type (3 short, 4 long, 7 bytes), values]
  const offsets: number[] = [];
  let at = 8;
  for (const piece of pieces) {
    offsets.push(at);
    at += piece.length + (piece.length & 1);
  }
  const entries: [number, number, number[]][] = [
    [256, 4, [width]],
    [257, 4, [height]],
    [258, 3, new Array(samples).fill(bits)],
    [259, 3, [spec.compression]],
    [262, 3, [spec.photometric]],
    ...(tile
      ? []
      : ([
          [273, 4, offsets],
          [278, 4, [pieceHeight]],
          [279, 4, pieces.map((p) => p.length)],
        ] as [number, number, number[]][])),
    [277, 3, [samples]],
    [284, 3, [1]],
    [317, 3, [spec.predictor ?? 1]],
    ...(tile
      ? ([
          [322, 4, [tile]],
          [323, 4, [tile]],
          [324, 4, offsets],
          [325, 4, pieces.map((p) => p.length)],
        ] as [number, number, number[]][])
      : []),
    ...(spec.extra !== undefined
      ? ([[338, 3, [spec.extra]]] as [number, number, number[]][])
      : []),
    [339, 3, new Array(samples).fill(spec.float ? 3 : 1)],
    ...(spec.icc
      ? ([[34675, 7, Array.from(spec.icc)]] as [number, number, number[]][])
      : []),
  ];
  const size = (type: number) => (type === 3 ? 2 : type === 7 ? 1 : 4);
  const directory = at;
  let values = directory + 2 + entries.length * 12 + 4;
  const far = entries.map(([, type, v]) => {
    const bytes = v.length * size(type);
    if (bytes <= 4) return -1;
    const where = values;
    values += bytes + (bytes & 1);
    return where;
  });
  const out = new Uint8Array(values);
  const view = new DataView(out.buffer);
  out.set(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  view.setUint16(2, 42, little);
  view.setUint32(4, directory, little);
  pieces.forEach((piece, k) => {
    out.set(piece, offsets[k]);
  });
  view.setUint16(directory, entries.length, little);
  entries.forEach(([tag, type, v], k) => {
    const entry = directory + 2 + k * 12;
    view.setUint16(entry, tag, little);
    view.setUint16(entry + 2, type, little);
    view.setUint32(entry + 4, v.length, little);
    const where = far[k] >= 0 ? far[k] : entry + 8;
    if (far[k] >= 0) view.setUint32(entry + 8, where, little);
    v.forEach((n, i) => {
      if (type === 3) view.setUint16(where + i * 2, n, little);
      else if (type === 7) view.setUint8(where + i, n);
      else view.setUint32(where + i * 4, n, little);
    });
  });
  return out;
}

/** Floats that mean something: brighter than white, below black, fine steps. */
const light = (x: number, y: number, c: number) =>
  Math.fround((x - 3) * 0.37 + y * 0.011 + c * 1.5 + 1e-5 * x * y);

describe('TIFF at full precision', () => {
  it('reads 32-bit floats with the floating-point predictor, Deflate, either byte order, strips or tiles', async () => {
    for (const little of [true, false]) {
      for (const tile of [undefined, 16]) {
        const width = 21;
        const height = 18;
        const file = await tiffFile({
          little,
          width,
          height,
          samples: 3,
          bits: 32,
          float: true,
          photometric: 2,
          compression: 8,
          predictor: 3,
          tile,
          sample: light,
        });
        const picture = await decodeTiffFloat(file);
        expect(picture).toMatchObject({
          width,
          height,
          bits: 32,
          linear: true,
        });
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const p = (y * width + x) * 4;
            expect(Array.from(picture.data.subarray(p, p + 4))).toEqual([
              light(x, y, 0),
              light(x, y, 1),
              light(x, y, 2),
              1,
            ]);
          }
        }
      }
    }
  });

  it('reads plain 32-bit floats with alpha, gray and RGB', async () => {
    const gray = await decodeTiffFloat(
      await tiffFile({
        little: true,
        width: 5,
        height: 4,
        samples: 2,
        bits: 32,
        float: true,
        photometric: 1,
        compression: 1,
        extra: 2,
        sample: (x, y, c) => (c ? 0.25 : light(x, y, 0)),
      }),
    );
    expect(Array.from(gray.data.subarray(4, 8))).toEqual([
      light(1, 0, 0),
      light(1, 0, 0),
      light(1, 0, 0),
      0.25,
    ]);
  });

  it('reads 16-bit RGBA, LZW with the horizontal predictor, within 1/65535, its profile kept', async () => {
    const icc = writeIcc(RGB_SPACES['adobe-rgb']);
    const value = (x: number, y: number, c: number) =>
      (x * 9001 + y * 517 + c * 20011) & 65535;
    for (const little of [true, false]) {
      const width = 19;
      const height = 7;
      const picture = await decodeTiffFloat(
        await tiffFile({
          little,
          width,
          height,
          samples: 4,
          bits: 16,
          photometric: 2,
          compression: 5,
          predictor: 2,
          extra: 2,
          icc,
          sample: value,
        }),
      );
      expect(picture.bits).toBe(16);
      expect(picture.linear).toBeUndefined();
      expect(picture.profile).toEqual(icc);
      for (let p = 0; p < width * height; p++) {
        for (let c = 0; c < 4; c++) {
          const want = value(p % width, Math.floor(p / width), c);
          expect(Math.round(picture.data[p * 4 + c] * 65535)).toBe(want);
        }
      }
      // Two neighbours a step apart stay apart.
      expect(new Set(picture.data).size).toBeGreaterThan(width * height * 3);
    }
  });

  it('undoes premultiplied alpha, and reads WhiteIsZero gray in PackBits', async () => {
    const premultiplied = await decodeTiffFloat(
      await tiffFile({
        little: true,
        width: 1,
        height: 1,
        samples: 4,
        bits: 16,
        photometric: 2,
        compression: 1,
        extra: 1,
        sample: (_, __, c) => [16384, 8192, 0, 32768][c],
      }),
    );
    const [r, g, b, a] = premultiplied.data;
    expect(a).toBeCloseTo(32768 / 65535, 6);
    expect(r).toBeCloseTo(0.5, 6);
    expect(g).toBeCloseTo(0.25, 6);
    expect(b).toBe(0);
    const white = await decodeTiffFloat(
      await tiffFile({
        little: false,
        width: 3,
        height: 1,
        samples: 1,
        bits: 8,
        photometric: 0,
        compression: 32773,
        sample: (x) => [0, 51, 255][x],
      }),
    );
    expect([0, 4, 8].map((i) => white.data[i])).toEqual(
      [1, 1 - 51 / 255, 0].map(Math.fround),
    );
  });

  it('leaves CMYK to the 8-bit reader, which still turns floats down', async () => {
    const cmyk = await tiffFile({
      little: true,
      width: 2,
      height: 2,
      samples: 4,
      bits: 8,
      photometric: 5,
      compression: 1,
      sample: () => 10,
    });
    await expect(decodeTiffFloat(cmyk)).rejects.toThrow('CMYK');
    expect((await decodeTiff(cmyk)).width).toBe(2);
    const floats = await tiffFile({
      little: true,
      width: 2,
      height: 2,
      samples: 3,
      bits: 32,
      float: true,
      photometric: 2,
      compression: 1,
      sample: light,
    });
    await expect(decodeTiff(floats)).rejects.toThrow('32-bit');
  });

  it('reads 16-bit tiles as the 8-bit reader does, a byte for the top of each value', async () => {
    const file = await tiffFile({
      little: true,
      width: 20,
      height: 9,
      samples: 3,
      bits: 16,
      photometric: 2,
      compression: 5,
      predictor: 2,
      tile: 16,
      sample: (x, y, c) => (x * 3001 + y * 11 + c * 777) & 65535,
    });
    const [eight, full] = await Promise.all([
      decodeTiff(file),
      decodeTiffFloat(file),
    ]);
    for (let i = 0; i < eight.data.length; i++) {
      expect(eight.data[i]).toBe(
        i % 4 === 3 ? 255 : Math.round(full.data[i] * 65535) >> 8,
      );
    }
  });
});
