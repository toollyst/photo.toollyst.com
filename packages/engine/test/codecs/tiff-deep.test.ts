import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { linearOf, linearSrgbIcc } from '../../src/codecs/float-picture';
import { decodeTiff, encodeTiff } from '../../src/codecs/tiff';
import { encodeDeepTiff } from '../../testing/deep-files';

/*
 * The 16- and 32-bit writer, read back by a small reader here that undoes
 * Deflate and both predictors to the last bit: the codec's own reader
 * (decodeTiff) still gives 8 bits and no floats, so it only checks that a
 * 16-bit file opens.
 */

/** A little-endian TIFF's first directory, its strips joined and un-predicted, the samples as numbers. */
function readTiff(file: Uint8Array) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  expect([file[0], file[1], view.getUint16(2, true)]).toEqual([0x49, 0x49, 42]);
  const directory = view.getUint32(4, true);
  const tags = new Map<number, number[] | Uint8Array>();
  for (let k = 0; k < view.getUint16(directory, true); k++) {
    const at = directory + 2 + k * 12;
    const tag = view.getUint16(at, true);
    const type = view.getUint16(at + 2, true);
    const count = view.getUint32(at + 4, true);
    const size = { 3: 2, 4: 4, 5: 8, 7: 1 }[type] ?? 1;
    const where = count * size > 4 ? view.getUint32(at + 8, true) : at + 8;
    if (type === 7) {
      tags.set(tag, file.slice(where, where + count));
      continue;
    }
    tags.set(
      tag,
      Array.from({ length: count }, (_, i) =>
        type === 3
          ? view.getUint16(where + i * 2, true)
          : type === 5
            ? view.getUint32(where + i * 8, true) /
              view.getUint32(where + i * 8 + 4, true)
            : view.getUint32(where + i * 4, true),
      ),
    );
  }
  const one = (tag: number) => (tags.get(tag) as number[] | undefined)?.[0];
  const width = one(256) ?? 0;
  const height = one(257) ?? 0;
  const samples = one(277) ?? 0;
  const bits = one(258) ?? 0;
  const compression = one(259);
  const predictor = one(317) ?? 1;
  const rowsPerStrip = one(278) ?? height;
  const offsets = tags.get(273) as number[];
  const counts = tags.get(279) as number[];
  const bytesPer = bits / 8;
  const rowBytes = width * samples * bytesPer;
  const values = new Float64Array(width * height * samples);
  offsets.forEach((offset, k) => {
    const stored = file.subarray(offset, offset + counts[k]);
    const raw = new Uint8Array(
      compression === 8 ? inflateSync(stored) : stored,
    );
    const rows = raw.length / rowBytes;
    for (let y = 0; y < rows; y++) {
      const row = raw.subarray(y * rowBytes, (y + 1) * rowBytes);
      const count = width * samples;
      const to = (k * rowsPerStrip + y) * count;
      if (bits === 16) {
        for (let i = 0; i < count; i++) {
          let v = row[i * 2] | (row[i * 2 + 1] << 8);
          if (predictor === 2 && i >= samples) {
            v = (v + values[to + i - samples]) & 65535;
          }
          values[to + i] = v;
        }
        continue;
      }
      if (predictor === 3) {
        for (let i = samples; i < row.length; i++) {
          row[i] = (row[i] + row[i - samples]) & 255;
        }
      }
      const bytes = new DataView(new ArrayBuffer(4));
      for (let i = 0; i < count; i++) {
        if (predictor === 3) {
          for (let b = 0; b < 4; b++) bytes.setUint8(b, row[b * count + i]);
          values[to + i] = bytes.getFloat32(0, false);
        } else {
          values[to + i] = new DataView(row.buffer, row.byteOffset).getFloat32(
            i * 4,
            true,
          );
        }
      }
    }
  });
  return { tags, one, width, height, samples, bits, values };
}

/** Colors past both ends and a soft alpha (or none). */
function picture(width: number, height: number, alpha: boolean) {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(
        [
          (x / (width - 1)) * 3 - 1,
          y / (height - 1),
          ((x * 31 + y * 17) % 1000) / 999,
          alpha ? x / (width - 1) : 1,
        ],
        (y * width + x) * 4,
      );
    }
  }
  return { data, width, height };
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

describe('TIFF at 16 and 32 bits', () => {
  it('writes 16-bit RGB, Deflate and plain, every sample within 1/65535', async () => {
    const source = picture(97, 61, false);
    for (const compression of ['deflate', 'none'] as const) {
      const file = readTiff(
        await encodeDeepTiff(source, { bits: 16, compression, dpi: 300 }),
      );
      expect(file.tags.get(258)).toEqual([16, 16, 16]);
      expect(file.tags.get(339)).toEqual([1, 1, 1]);
      expect(file.one(259)).toBe(compression === 'deflate' ? 8 : 1);
      expect(file.one(317)).toBe(compression === 'deflate' ? 2 : 1);
      expect(file.one(282)).toBe(300);
      expect(file.tags.has(338)).toBe(false);
      expect(file.tags.has(34675)).toBe(false);
      let worst = 0;
      for (let p = 0; p < 97 * 61; p++) {
        for (let c = 0; c < 3; c++) {
          const want = clamp(source.data[p * 4 + c]);
          worst = Math.max(
            worst,
            Math.abs(file.values[p * 3 + c] / 65535 - want),
          );
        }
      }
      expect(worst).toBeLessThanOrEqual(0.5 / 65535 + 1e-9);
    }
  });

  it('opens in the codec’s own reader as the same picture', async () => {
    const source = picture(40, 30, true);
    const read = await decodeTiff(
      await encodeDeepTiff(source, { bits: 16 }),
      async (bytes) => new Uint8Array(inflateSync(bytes)),
    );
    expect([read.width, read.height]).toEqual([40, 30]);
    for (let i = 0; i < 40 * 30 * 4; i++) {
      const want = Math.round(clamp(source.data[i]) * 65535) >> 8;
      expect(read.data[i]).toBe(want);
    }
  });

  it('writes 32-bit floats, nothing cut, linear light with a linear profile by default', async () => {
    const source = picture(53, 29, true);
    for (const compression of ['deflate', 'none'] as const) {
      const file = readTiff(
        await encodeDeepTiff(source, { bits: 32, compression }),
      );
      expect(file.tags.get(258)).toEqual([32, 32, 32, 32]);
      expect(file.tags.get(339)).toEqual([3, 3, 3, 3]);
      expect(file.tags.get(338)).toEqual([2]);
      expect(file.one(317)).toBe(compression === 'deflate' ? 3 : 1);
      expect(file.tags.get(34675)).toEqual(linearSrgbIcc());
      for (let i = 0; i < source.data.length; i++) {
        const v = source.data[i];
        const want = i % 4 === 3 ? v : Math.fround(linearOf(v));
        expect(file.values[i]).toBe(want);
      }
    }
    // Past both ends survives: -1 → −1 linear, 2 → 4.95…
    expect(linearOf(-1)).toBe(-1);
    expect(linearOf(2)).toBeGreaterThan(4.9);
  });

  it('writes 32-bit samples as given with the profile given', async () => {
    const source = picture(20, 10, false);
    const icc = Uint8Array.from({ length: 128 }, (_, i) => i);
    const file = readTiff(
      await encodeDeepTiff(source, { bits: 32, transfer: 'as-given', icc }),
    );
    expect(file.samples).toBe(3);
    expect(file.tags.get(34675)).toEqual(icc);
    for (let p = 0; p < 200; p++) {
      for (let c = 0; c < 3; c++) {
        expect(file.values[p * 3 + c]).toBe(source.data[p * 4 + c]);
      }
    }
  });

  it('leaves the 8-bit writer as it was', async () => {
    const data = Uint8ClampedArray.from({ length: 64 }, (_, i) => i * 4);
    const read = await decodeTiff(encodeTiff({ data, width: 4, height: 4 }));
    expect(read.data).toEqual(data);
  });
});
