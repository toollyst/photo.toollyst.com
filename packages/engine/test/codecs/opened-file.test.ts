import { describe, expect, it } from 'vitest';

import { encodeExr } from '../../src/codecs/exr';
import type { FloatPicture } from '../../src/codecs/float-picture';
import {
  decodeOpened,
  openedBytesOf,
  openedKindOf,
} from '../../src/codecs/opened-file';
import { encodePng16 } from '../../src/codecs/png16';
import { encodePsd as psdFile } from '../../src/codecs/psd-file';
import {
  decodeTiffInk,
  encodeCmykTiff,
  encodeDeepTiff,
  encodeTiff,
  LowerPrecision,
} from '../../src/codecs/tiff';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { toWorkingSpace } from '../../src/color/working-space';
import { exrParts, NONE } from './exr-files';

/** `encodePsd`'s file as bytes (it is a Blob of its parts). */
const encodePsd = async (...args: Parameters<typeof psdFile>) =>
  new Uint8Array(await (await psdFile(...args)).arrayBuffer());

/*
 * The files the platform can't decode, read at their own depth when a
 * person opens them (docs/high-bit-pipeline.md, P2): the picture in the
 * working space, as the 8-bit engine's bytes until the 32-bit engine, and
 * the bits a sample the file had, which the photo keeps.
 */

const inflate = async (bytes: Uint8Array) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer(),
  );

/** 1024 levels across, 16 bits apart: four to an 8-bit step. */
function fine(width = 256, height = 2): FloatPicture {
  const data = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const v = (0x3000 + (p % width) * 16) / 65535;
    data.set([v, v * 0.5, 1 - v, 1], p * 4);
  }
  return { width, height, data };
}

/** Each sample as the 8-bit engine takes it: rounded, cut to 0–1. */
const byte = (v: number) => Math.min(255, Math.max(0, Math.round(v * 255)));

describe('a file the platform can’t decode', () => {
  it('knows the kinds it reads by their first bytes', async () => {
    const picture = fine(4, 1);
    expect(openedKindOf(await encodeDeepTiff(picture, { bits: 16 }))).toBe(
      'tiff',
    );
    expect(openedKindOf(await encodeExr(picture))).toBe('exr');
    expect(openedKindOf(await encodePsd(picture, { depth: 16 }))).toBe('psd');
    const png = await encodePng16(picture);
    expect(openedKindOf(png)).toBeNull();
    await expect(decodeOpened(png, inflate)).rejects.toThrow('not a TIFF');
  });

  it('reads a 16-bit TIFF at 16 bits, its bytes the nearest of each level', async () => {
    const picture = fine();
    const file = await encodeDeepTiff(picture, { bits: 16 });
    expect((await decodeOpened(file, inflate)).bits).toBe(16);
    const read = await openedBytesOf(file, inflate);
    expect([read.width, read.height, read.bits]).toEqual([256, 2, 16]);
    for (let i = 0; i < picture.data.length; i++) {
      const level = Math.round(picture.data[i] * 65535);
      expect(read.data[i]).toBe(byte(level / 65535));
    }
  });

  it('reads a 32-bit float TIFF and an OpenEXR as light, past white cut only for the 8-bit engine', async () => {
    const picture = fine(8, 1);
    picture.data[0] = 3;
    picture.data[1] = -0.2;
    for (const [file, bits] of [
      [await encodeDeepTiff(picture, { bits: 32 }), 32],
      [await encodeExr(picture, { pixelType: 'float' }), 32],
      [await encodeExr(picture), 16],
    ] as const) {
      const deep = await decodeOpened(file, inflate);
      expect(deep.linear).toBe(true);
      // The float keeps what 8 bits can't.
      expect(toWorkingSpace(deep).data[0]).toBeGreaterThan(2.9);
      const read = await openedBytesOf(file, inflate);
      expect(read.bits).toBe(bits);
      expect([read.data[0], read.data[1]]).toEqual([255, 0]);
      for (let i = 4; i < picture.data.length; i++) {
        expect(Math.abs(read.data[i] - picture.data[i] * 255)).toBeLessThan(
          bits === 16 ? 0.6 : 0.501,
        );
      }
    }
  });

  it('brings a TIFF’s colors from its profile into the working space', async () => {
    const color = {
      width: 1,
      height: 1,
      data: Float32Array.of(0.2, 0.6, 0.3, 1),
    };
    const icc = writeIcc(RGB_SPACES['adobe-rgb']);
    const file = await encodeDeepTiff(color, { bits: 16, icc });
    const read = await openedBytesOf(file, inflate);
    const meant = toWorkingSpace({ ...color, profile: icc }).data;
    expect([...read.data.subarray(0, 3)]).toEqual(
      [0, 1, 2].map((c) => byte(meant[c])),
    );
    // Not the samples as they stand: Adobe RGB's green is wider.
    expect(read.data[1]).not.toBe(byte(0.6));
  });

  it('reads a Photoshop file’s own picture at its depth', async () => {
    const picture = fine();
    for (const depth of [8, 16, 32] as const) {
      const read = await openedBytesOf(
        await encodePsd(picture, { depth }),
        inflate,
      );
      expect(read.bits).toBe(depth);
      let worst = 0;
      for (let i = 0; i < picture.data.length; i++) {
        worst = Math.max(worst, Math.abs(read.data[i] - picture.data[i] * 255));
      }
      // 8 bits are dithered as Photoshop's are; deeper, the nearest byte
      // (32 bits through float32's rounding of linear light).
      expect(worst).toBeLessThanOrEqual(depth === 8 ? 1 : 0.51);
    }
  });

  it('reads a CMYK TIFF at 8 bits through its press, and an 8-bit one as its bytes', async () => {
    const cmyk = encodeCmykTiff(
      { ink: Uint8Array.of(0, 0, 0, 0, 255, 0, 0, 0), width: 2, height: 1 },
      72,
      new Uint8Array(),
    );
    const ink = await openedBytesOf(cmyk, inflate);
    expect(ink.bits).toBe(8);
    expect([...ink.data.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    const data = Uint8ClampedArray.of(10, 20, 30, 255, 200, 100, 0, 128);
    const plain = await openedBytesOf(
      encodeTiff({ data, width: 2, height: 1 }),
      inflate,
    );
    expect(plain.bits).toBe(8);
    expect([...plain.data]).toEqual([...data]);
  });

  it('reads a CMYK TIFF’s ink as it is, its transparency and profile, for the GPU to show', async () => {
    const icc = writeIcc(RGB_SPACES['adobe-rgb']);
    const cmyk = encodeCmykTiff(
      {
        ink: Uint8Array.of(0, 51, 102, 255, 255, 0, 0, 0),
        alpha: Uint8Array.of(255, 128),
        width: 2,
        height: 1,
      },
      72,
      icc,
    );
    const read = await decodeTiffInk(cmyk, inflate);
    expect([read.width, read.height, read.bits]).toEqual([2, 1, 8]);
    expect([...read.ink]).toEqual(
      [0, 51, 102, 255, 255, 0, 0, 0].map((v) => Math.fround(v / 255)),
    );
    expect([...(read.alpha ?? [])]).toEqual([1, Math.fround(128 / 255)]);
    expect(read.icc).toEqual(icc);
    // Opaque ink has no transparency; RGB is not ink.
    const opaque = encodeCmykTiff(
      { ink: new Uint8Array(4), width: 1, height: 1 },
      72,
      icc,
    );
    expect((await decodeTiffInk(opaque, inflate)).alpha).toBeNull();
    const rgb = encodeTiff({
      data: new Uint8ClampedArray(4),
      width: 1,
      height: 1,
    });
    await expect(decodeTiffInk(rgb, inflate)).rejects.toBeInstanceOf(
      LowerPrecision,
    );
  });

  it('says what of the file the picture leaves out: an OpenEXR’s other parts', async () => {
    const planes = ['R', 'G', 'B'].map((name) => ({
      name,
      type: 1 as const,
      value: () => 0.5,
    }));
    const part = { planes, width: 2, height: 2, compression: NONE };
    const two = await openedBytesOf(
      exrParts([
        { ...part, name: 'a' },
        { ...part, name: 'b' },
      ]),
      inflate,
    );
    expect(two.skipped).toEqual([
      'the file’s other parts (only its first picture came in)',
    ]);
    const one = await openedBytesOf(exrParts([part]), inflate);
    expect(one.skipped).toBeUndefined();
  });
});
