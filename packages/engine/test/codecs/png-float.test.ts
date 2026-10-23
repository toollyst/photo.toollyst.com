import { describe, expect, it } from 'vitest';

import { chunkBytes } from '../../src/codecs/apng';
import { decodePngFloat } from '../../src/codecs/png-float';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { deflate, pngFile } from './png-file';

const u32s = (...values: number[]) => {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => {
    view.setUint32(i * 4, v);
  });
  return out;
};

/** A 16-bit value that changes everywhere, by x, y and channel. */
const busy = (x: number, y: number, c: number) =>
  (x * 4099 + y * 7919 + c * 30011 + x * y * 13) & 65535;

describe('PNG at full bit depth', () => {
  it('keeps 16-bit values a step of 1/65535 apart (the browser’s decode makes them one)', async () => {
    const values = [32768, 32769, 32770, 32771, 0, 1, 65534, 65535];
    const file = await pngFile({
      width: 4,
      height: 2,
      depth: 16,
      colorType: 0,
      sample: (x, y) => values[y * 4 + x],
    });
    const picture = await decodePngFloat(file);
    expect(picture.bits).toBe(16);
    const reds = Array.from({ length: 8 }, (_, p) => picture.data[p * 4]);
    expect(new Set(reds).size).toBe(8);
    expect(reds.map((v) => Math.round(v * 65535))).toEqual(values);
    for (let p = 0; p < 8; p++) {
      expect(picture.data[p * 4 + 1]).toBe(reds[p]);
      expect(picture.data[p * 4 + 3]).toBe(1);
    }
  });

  it('reads 16-bit RGBA through all five filters, each value within 1/65535', async () => {
    const width = 23;
    const height = 15;
    const file = await pngFile({
      width,
      height,
      depth: 16,
      colorType: 6,
      sample: busy,
      filter: (row) => row % 5,
    });
    const { data } = await decodePngFloat(file);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        for (let c = 0; c < 4; c++) {
          const v = data[(y * width + x) * 4 + c];
          // As near as a float holds it: back to the same 16 bits.
          expect(Math.abs(v - busy(x, y, c) / 65535)).toBeLessThan(1e-7);
          expect(Math.round(v * 65535)).toBe(busy(x, y, c));
        }
      }
    }
  });

  it('reads Adam7 interlacing the same as the rows in order, small sizes too', async () => {
    for (const [width, height] of [
      [13, 11],
      [1, 1],
      [3, 2],
      [9, 1],
    ]) {
      for (const [depth, colorType] of [
        [16, 2],
        [8, 4],
        [2, 0],
      ]) {
        const sample = (x: number, y: number, c: number) =>
          busy(x, y, c) >> (16 - depth);
        const plain = await decodePngFloat(
          await pngFile({ width, height, depth, colorType, sample }),
        );
        const interlaced = await decodePngFloat(
          await pngFile({
            width,
            height,
            depth,
            colorType,
            sample,
            interlace: true,
            filter: (row) => (row * 3) % 5,
          }),
        );
        expect(interlaced.data).toEqual(plain.data);
      }
    }
  });

  it('reads 1-, 2- and 4-bit gray as their steps', async () => {
    for (const depth of [1, 2, 4]) {
      const max = 2 ** depth - 1;
      const width = 11;
      const file = await pngFile({
        width,
        height: 3,
        depth,
        colorType: 0,
        sample: (x, y) => (x + y) % (max + 1),
      });
      const picture = await decodePngFloat(file);
      expect(picture.bits).toBe(depth);
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < width; x++) {
          expect(picture.data[(y * width + x) * 4]).toBeCloseTo(
            ((x + y) % (max + 1)) / max,
            6,
          );
        }
      }
    }
  });

  it('reads a 4-bit palette with its tRNS as alpha', async () => {
    const palette = Uint8Array.from([
      255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 20, 30, 200, 100, 50,
    ]);
    const trns = Uint8Array.of(0, 128, 255);
    const file = await pngFile({
      width: 5,
      height: 2,
      depth: 4,
      colorType: 3,
      sample: (x, y) => (x + y) % 5,
      chunks: [
        ['PLTE', palette],
        ['tRNS', trns],
      ],
      interlace: true,
    });
    const picture = await decodePngFloat(file);
    expect(picture.bits).toBe(8);
    for (let p = 0; p < 10; p++) {
      const i = ((p % 5) + Math.floor(p / 5)) % 5;
      expect(Array.from(picture.data.subarray(p * 4, p * 4 + 4))).toEqual(
        [
          palette[i * 3] / 255,
          palette[i * 3 + 1] / 255,
          palette[i * 3 + 2] / 255,
          (trns[i] ?? 255) / 255,
        ].map(Math.fround),
      );
    }
  });

  it('makes the one tRNS color of gray and RGB see-through', async () => {
    const gray = await decodePngFloat(
      await pngFile({
        width: 3,
        height: 1,
        depth: 16,
        colorType: 0,
        sample: (x) => [1000, 1001, 1000][x],
        chunks: [['tRNS', Uint8Array.of(1000 >> 8, 1000 & 255)]],
      }),
    );
    expect([3, 7, 11].map((i) => gray.data[i])).toEqual([0, 1, 0]);
    const rgb = await decodePngFloat(
      await pngFile({
        width: 2,
        height: 1,
        depth: 8,
        colorType: 2,
        sample: (x, _, c) => (x ? [1, 2, 3][c] : [1, 2, 4][c]),
        chunks: [['tRNS', Uint8Array.of(0, 1, 0, 2, 0, 3)]],
      }),
    );
    expect([rgb.data[3], rgb.data[7]]).toEqual([1, 0]);
  });

  it('keeps the iCCP profile, and names the colors of cHRM and gAMA when there is none', async () => {
    const icc = writeIcc(RGB_SPACES['display-p3']);
    const base = {
      width: 1,
      height: 1,
      depth: 8,
      colorType: 2,
      sample: () => 128,
    };
    const withIcc = await decodePngFloat(
      await pngFile({
        ...base,
        chunks: [
          [
            'iCCP',
            Uint8Array.from([
              ...new TextEncoder().encode('Display P3'),
              0,
              0,
              ...(await deflate(icc)),
            ]),
          ],
        ],
      }),
    );
    expect(withIcc.profile).toEqual(icc);
    expect(withIcc.space).toBeUndefined();

    // sRGB says sRGB, whatever gAMA says beside it.
    const srgb = await decodePngFloat(
      await pngFile({
        ...base,
        chunks: [
          ['sRGB', Uint8Array.of(0)],
          ['gAMA', u32s(100000)],
        ],
      }),
    );
    expect(srgb.profile ?? srgb.space).toBeUndefined();
    // gAMA 1/2.2 alone is sRGB too.
    const twoTwo = await decodePngFloat(
      await pngFile({ ...base, chunks: [['gAMA', u32s(45455)]] }),
    );
    expect(twoTwo.space).toBeUndefined();

    // Adobe RGB's chromaticities and gamma.
    const adobe = await decodePngFloat(
      await pngFile({
        ...base,
        chunks: [
          ['gAMA', u32s(45471)],
          ['cHRM', u32s(31270, 32900, 64000, 33000, 21000, 71000, 15000, 6000)],
        ],
      }),
    );
    const shaper = adobe.space?.shaper;
    expect(shaper?.curves[0]).toEqual({ kind: 'gamma', gamma: 1 / 0.45471 });
    const want = RGB_SPACES['adobe-rgb'].shaper?.primaries ?? [];
    shaper?.primaries?.forEach((p, i) => {
      p.forEach((v, k) => {
        expect(v).toBeCloseTo(want[i][k], 4);
      });
    });
  });

  it('says what it can’t read', async () => {
    const good = await pngFile({
      width: 2,
      height: 2,
      depth: 8,
      colorType: 0,
      sample: () => 1,
    });
    await expect(decodePngFloat(Uint8Array.of(1, 2, 3))).rejects.toThrow(
      'Not a PNG',
    );
    // The same header with other rows: a filter of 9, then one row short.
    const withRows = async (rows: number[]) =>
      Uint8Array.from([
        ...good.subarray(0, 33),
        ...chunkBytes('IDAT', await deflate(Uint8Array.from(rows))),
        ...chunkBytes('IEND', new Uint8Array(0)),
      ]);
    const broken = await withRows([9, 1, 1, 0, 1, 1]);
    await expect(decodePngFloat(broken)).rejects.toThrow('row filter');
    const short = await withRows([0, 1, 1]);
    await expect(decodePngFloat(short)).rejects.toThrow('cut short');
  });
});
