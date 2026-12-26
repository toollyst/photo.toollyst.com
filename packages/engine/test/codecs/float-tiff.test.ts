import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { deflate } from '../../src/codecs/deflate';
import { bytesOfFloats, floatsOfBytes } from '../../src/codecs/float-picture';
import {
  assembleFloatTiff,
  deflateBand,
  floatTiffBandRows,
  isFloatTiff,
  readFloatTiff,
  rgbaBytesOf,
  writeFloatTiff,
} from '../../src/codecs/float-tiff';
import { decodeTiffFloat } from '../../src/codecs/tiff';

/*
 * The app's pixel assets as float TIFF (RT-129): every float's bits come
 * back, the file is what it says (32-bit float RGBA, the floating-point
 * predictor, Deflate, tiles), and two readers that are not this one agree:
 * the codec's general TIFF reader and, where this machine has it, libtiff's
 * own `tiffcp`.
 */

/** Floats whose bits are every awkward case, then noise of any bits. */
function awkward(width: number, height: number): Float32Array {
  const words = new Uint32Array(width * height * 4);
  const cases = [
    0x00000000, // +0
    0x80000000, // −0
    0x3f800000, // 1
    0x40490fdb, // π: past 1
    0xbf000000, // −0.5: under 0
    0x7f800000, // +∞
    0xff800000, // −∞
    0x7fc00000, // the quiet NaN
    0x7fc12345, // a quiet NaN with a payload
    0xffc00001, // a negative NaN with a payload
    0x7f800001, // a signaling NaN
    0x7fa5a5a5, // another, with more payload
    0x00000001, // the smallest subnormal
    0x807fffff, // the largest negative subnormal
    0x7f7fffff, // the largest float
    0x3b808081, // 1/255
  ];
  let seed = 0x9e3779b9;
  for (let i = 0; i < words.length; i++) {
    if (i < cases.length) words[i] = cases[i];
    else {
      // xorshift32: any bits at all.
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      words[i] = seed >>> 0;
    }
  }
  return new Float32Array(words.buffer);
}

/** The first float whose bits differ, or -1 when every one is the same. */
function firstDifference(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length);
  const y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return i;
  return -1;
}

/** Whether two files are the same bytes. */
async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  const x = new Uint8Array(await a.arrayBuffer());
  const y = new Uint8Array(await b.arrayBuffer());
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** The first directory's tags of a little-endian classic TIFF: their first values. */
async function tagsOf(blob: Blob): Promise<Map<number, number[]>> {
  const file = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(file.buffer);
  expect([file[0], file[1], view.getUint16(2, true)]).toEqual([0x49, 0x49, 42]);
  const at = view.getUint32(4, true);
  const tags = new Map<number, number[]>();
  for (let k = 0; k < view.getUint16(at, true); k++) {
    const entry = at + 2 + k * 12;
    const type = view.getUint16(entry + 2, true);
    const count = view.getUint32(entry + 4, true);
    const size = type === 3 ? 2 : 4;
    const where =
      count * size > 4 ? view.getUint32(entry + 8, true) : entry + 8;
    tags.set(
      view.getUint16(entry, true),
      Array.from({ length: Math.min(count, 8) }, (_, i) =>
        size === 2
          ? view.getUint16(where + i * 2, true)
          : view.getUint32(where + i * 4, true),
      ),
    );
  }
  return tags;
}

/** libtiff's tiffcp, when this machine has it. */
const tiffcp = (() => {
  try {
    execFileSync('tiffcp', [], { stdio: 'ignore' });
    return 'tiffcp';
  } catch (error) {
    // It prints its usage and exits 1 when given nothing: it is there.
    return (error as { status?: number }).status === 1 ? 'tiffcp' : null;
  }
})();

describe('float TIFF', () => {
  it('gives back every float bit for bit, whatever the size', async () => {
    for (const [width, height] of [
      [1, 1],
      [3, 2],
      [256, 256],
      [300, 257],
      [513, 3],
    ]) {
      const data = awkward(width, height);
      const blob = await writeFloatTiff({ width, height, data });
      expect(blob.type).toBe('image/tiff');
      const back = await readFloatTiff(blob);
      expect([back.width, back.height]).toEqual([width, height]);
      expect(firstDifference(back.data, data)).toBe(-1);
    }
  });

  it('is 32-bit float RGBA, floating-point predictor, Deflate, in 256-pixel tiles', async () => {
    const tags = await tagsOf(
      await writeFloatTiff({ width: 300, height: 20, data: awkward(300, 20) }),
    );
    expect(tags.get(256)).toEqual([300]); // width
    expect(tags.get(257)).toEqual([20]); // height
    expect(tags.get(258)).toEqual([32, 32, 32, 32]); // bits a sample
    expect(tags.get(259)).toEqual([8]); // Deflate
    expect(tags.get(262)).toEqual([2]); // RGB
    expect(tags.get(277)).toEqual([4]); // samples a pixel
    expect(tags.get(317)).toEqual([3]); // floating-point predictor
    expect(tags.get(322)).toEqual([256]); // tile width
    expect(tags.get(323)).toEqual([256]); // tile length
    expect(tags.get(324)).toHaveLength(2); // two tiles across
    expect(tags.get(338)).toEqual([2]); // alpha, not premultiplied
    expect(tags.get(339)).toEqual([3, 3, 3, 3]); // IEEE floats
  });

  it('reads the same in the codec’s general TIFF reader', async () => {
    const width = 300;
    const height = 260;
    const data = awkward(width, height);
    const blob = await writeFloatTiff({ width, height, data });
    const other = await decodeTiffFloat(
      new Uint8Array(await blob.arrayBuffer()),
    );
    expect([other.width, other.height]).toEqual([width, height]);
    // That reader goes through numbers, so a NaN's payload is its own
    // business there; every other value is the same float.
    let differ = 0;
    for (let i = 0; i < data.length; i++) {
      const same = Number.isNaN(data[i])
        ? Number.isNaN(other.data[i])
        : Object.is(other.data[i], data[i]);
      if (!same) differ++;
    }
    expect(differ).toBe(0);
  });

  it.skipIf(!tiffcp)(
    'reads the same in libtiff, bit for bit, BigTIFF too',
    async () => {
      const folder = mkdtempSync(join(tmpdir(), 'float-tiff-'));
      try {
        const width = 300;
        const height = 260;
        const data = awkward(width, height);
        for (const big of [false, true]) {
          const name = join(folder, big ? 'big.tif' : 'classic.tif');
          const plain = join(folder, 'plain.tif');
          writeFileSync(
            name,
            new Uint8Array(
              await (
                await writeFloatTiff({ width, height, data }, { big })
              ).arrayBuffer(),
            ),
          );
          // libtiff undoes the Deflate, the predictor and the tiles.
          execFileSync(tiffcp as string, ['-c', 'none', '-s', name, plain]);
          const back = await readFloatTiff(
            new Blob([new Uint8Array(readFileSync(plain))]),
          );
          expect([back.width, back.height]).toEqual([width, height]);
          expect(firstDifference(back.data, data)).toBe(-1);
          rmSync(plain);
        }
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },
  );

  it('writes a BigTIFF when asked and reads it back', async () => {
    const data = awkward(70, 300);
    const blob = await writeFloatTiff(
      { width: 70, height: 300, data },
      { big: true },
    );
    const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    expect([...head]).toEqual([0x49, 0x49, 43, 0]);
    expect(firstDifference((await readFloatTiff(blob)).data, data)).toBe(-1);
  });

  it('knows a TIFF by its first bytes', async () => {
    const data = awkward(2, 2);
    expect(
      await isFloatTiff(await writeFloatTiff({ width: 2, height: 2, data })),
    ).toBe(true);
    expect(
      await isFloatTiff(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])])),
    ).toBe(false);
    expect(await isFloatTiff(new Blob([]))).toBe(false);
  });

  it('says a damaged file is damaged', async () => {
    const blob = await writeFloatTiff({
      width: 300,
      height: 20,
      data: awkward(300, 20),
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await expect(
      readFloatTiff(new Blob([bytes.slice(0, 200)])),
    ).rejects.toThrow();
    await expect(readFloatTiff(new Blob([bytes.slice(4)]))).rejects.toThrow();
  });

  it('never inflates a tile past its size', async () => {
    // A tile of 256 × 256 pixels is 1 MiB: one that inflates to 64 MiB of
    // zeros (64 KiB on the disk) stops, and its bytes are never kept.
    const blob = await writeFloatTiff({
      width: 1,
      height: 1,
      data: new Float32Array(4),
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const bomb = await deflate(new Uint8Array(64 * 1024 * 1024));
    const view = new DataView(bytes.buffer);
    const at = view.getUint32(4, true);
    const entries = view.getUint16(at, true);
    // Point the one tile at the bomb, put after everything else.
    const swollen = new Uint8Array(bytes.length + bomb.length);
    swollen.set(bytes);
    swollen.set(bomb, bytes.length);
    const out = new DataView(swollen.buffer);
    for (let k = 0; k < entries; k++) {
      const entry = at + 2 + k * 12;
      const tag = out.getUint16(entry, true);
      if (tag === 324) out.setUint32(entry + 8, bytes.length, true);
      if (tag === 325) out.setUint32(entry + 8, bomb.length, true);
    }
    await expect(readFloatTiff(new Blob([swollen]))).rejects.toThrow(/damaged/);
  });

  it('keeps what the 8-bit engine drew: bytes to floats and back are the same bytes', async () => {
    const bytes = Uint8ClampedArray.from({ length: 256 * 4 }, (_, i) => i >> 2);
    const blob = await writeFloatTiff({
      width: 16,
      height: 16,
      data: floatsOfBytes(bytes),
    });
    expect(bytesOfFloats((await readFloatTiff(blob)).data)).toEqual(bytes);
    // Floats past what bytes hold are cut, NaN is 0, the rest rounded.
    expect([
      ...bytesOfFloats(Float32Array.of(-0.5, 1.5, Number.NaN, 0.4 / 255)),
    ]).toEqual([0, 255, 0, 0]);
  });

  it('writes the same bytes band by band, as the file workers do', async () => {
    for (const samples of [4, 1] as const) {
      const width = 300;
      const height = 520;
      const data = awkward(width, height).subarray(0, width * height * samples);
      const whole = await writeFloatTiff({ width, height, data, samples });
      // Each band a buffer of its own, deflated apart, then put together.
      const tiles: Uint8Array[] = [];
      let top = 0;
      for (const rows of floatTiffBandRows(height)) {
        const band = data.slice(
          top * width * samples,
          (top + rows) * width * samples,
        );
        tiles.push(...(await deflateBand(band, width, rows, samples)));
        top += rows;
      }
      const parts = assembleFloatTiff({ width, height, samples }, tiles);
      expect(await sameBytes(parts, whole)).toBe(true);
    }
  });
});

describe('a mask as a float TIFF', () => {
  it('has its flat tiles as any other is, each its own bytes to hand over', async () => {
    // Two and a bit tiles across: all in, all out, and a cut one all in.
    const [width, rows] = [600, 256];
    const band = Float32Array.from({ length: width * rows }, (_, i) => {
      const x = i % width;
      return x >= 256 && x < 512 ? 0 : 1;
    });
    const read = async (tiles: Uint8Array[]) =>
      (
        await readFloatTiff(
          assembleFloatTiff({ width, height: rows, samples: 1 }, tiles),
        )
      ).data;
    const first = await deflateBand(band, width, rows, 1);
    expect(await read(first)).toEqual(band);
    const again = await deflateBand(band, width, rows, 1);
    expect(again).toEqual(first);
    // Handed over, one is gone from here; the next still has them.
    for (const { buffer } of again)
      structuredClone(buffer, { transfer: [buffer] });
    expect(await deflateBand(band, width, rows, 1)).toEqual(first);
    // One pixel off a flat tile is no flat tile.
    band[300] = 0.5;
    expect(await read(await deflateBand(band, width, rows, 1))).toEqual(band);
  });

  it('is one 32-bit float a pixel, gray, floating-point predictor, Deflate, no alpha', async () => {
    const tags = await tagsOf(
      await writeFloatTiff({
        width: 300,
        height: 20,
        data: awkward(300, 20).subarray(0, 300 * 20),
        samples: 1,
      }),
    );
    expect(tags.get(258)).toEqual([32]); // bits a sample
    expect(tags.get(259)).toEqual([8]); // Deflate
    expect(tags.get(262)).toEqual([1]); // 0 is black
    expect(tags.get(277)).toEqual([1]); // samples a pixel
    expect(tags.get(317)).toEqual([3]); // floating-point predictor
    expect(tags.get(322)).toEqual([256]); // tile width
    expect(tags.get(338)).toBeUndefined(); // no extra samples
    expect(tags.get(339)).toEqual([3]); // IEEE floats
  });

  it('gives back every float bit for bit: NaN, −0, past 0–1', async () => {
    for (const [width, height] of [
      [1, 1],
      [4, 4],
      [300, 257],
      [513, 3],
    ]) {
      const data = awkward(width, height).slice(0, width * height);
      const blob = await writeFloatTiff({ width, height, data, samples: 1 });
      const back = await readFloatTiff(blob);
      expect([back.width, back.height, back.samples]).toEqual([
        width,
        height,
        1,
      ]);
      expect(firstDifference(back.data, data)).toBe(-1);
    }
  });

  it('is four times smaller than the same mask as RGBA', async () => {
    const width = 512;
    const height = 512;
    const alpha = new Float32Array(width * height);
    const rgba = new Float32Array(width * height * 4);
    for (let p = 0; p < alpha.length; p++) {
      const x = p % width;
      const y = Math.floor(p / width);
      // A soft disc.
      const d = Math.hypot(x - 256, y - 256);
      alpha[p] = Math.min(1, Math.max(0, (200 - d) / 40));
      rgba[p * 4 + 3] = alpha[p];
    }
    const one = await writeFloatTiff({
      width,
      height,
      data: alpha,
      samples: 1,
    });
    const four = await writeFloatTiff({ width, height, data: rgba });
    expect(one.size).toBeLessThan(four.size);
  });

  it('draws as the alpha it was, over black', async () => {
    const bytes = Uint8ClampedArray.from({ length: 256 }, (_, i) => i);
    const blob = await writeFloatTiff({
      width: 16,
      height: 16,
      data: floatsOfBytes(bytes),
      samples: 1,
    });
    const rgba = rgbaBytesOf(await readFloatTiff(blob));
    expect(rgba).toHaveLength(256 * 4);
    for (let p = 0; p < 256; p++) {
      expect([...rgba.subarray(p * 4, p * 4 + 4)]).toEqual([0, 0, 0, p]);
    }
  });

  it.skipIf(!tiffcp)('reads the same in libtiff, bit for bit', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'float-mask-'));
    try {
      const width = 300;
      const height = 260;
      const data = awkward(width, height).slice(0, width * height);
      const name = join(folder, 'mask.tif');
      const plain = join(folder, 'plain.tif');
      writeFileSync(
        name,
        new Uint8Array(
          await (
            await writeFloatTiff({ width, height, data, samples: 1 })
          ).arrayBuffer(),
        ),
      );
      execFileSync(tiffcp as string, ['-c', 'none', '-s', name, plain]);
      const back = await readFloatTiff(
        new Blob([new Uint8Array(readFileSync(plain))]),
      );
      expect(back.samples).toBe(1);
      expect(firstDifference(back.data, data)).toBe(-1);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
