import { describe, expect, it } from 'vitest';

import { heifInfoOf, isHeifFile } from '../../src/codecs/heif-file';
import { type HeifSamples, heifPicture } from '../../src/codecs/heif-picture';
import {
  decodeOpened,
  openedBytesOf,
  openedKindOf,
} from '../../src/codecs/opened-file';
import { hlgScene, pqLight, REFERENCE_WHITE } from '../../src/color/cicp';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { toWorkingSpace } from '../../src/color/working-space';
import { heifTestFile } from '../../testing/heif';

/*
 * HEIC and AVIF at 10 and 12 bits (docs/high-bit-pipeline.md, P2): what
 * the file's boxes say (codec, bits, colors, turns), and the decoder's
 * samples as floats in the working space, HDR's light past white kept.
 * The files are put together in code with no coded picture; a stand-in
 * decoder gives the samples, as the CDN's libheif and libavif would.
 */

const noInflate = async (): Promise<Uint8Array> => {
  throw new Error('No Deflate in a HEIF file.');
};

/** PQ's signal for light in cd/m² (SMPTE ST 2084's inverse EOTF), written apart from the reader's. */
function pqSignal(nits: number): number {
  const m1 = 0.1593017578125;
  const m2 = 78.84375;
  const c1 = 0.8359375;
  const c2 = 18.8515625;
  const c3 = 18.6875;
  const y = (nits / 10000) ** m1;
  return ((c1 + c2 * y) / (1 + c3 * y)) ** m2;
}

/** Samples a decoder gives: each pixel's RGBA as 0–1, at `bits`. */
function samples(
  width: number,
  height: number,
  bits: number,
  pixel: (x: number, y: number) => number[],
  transformed = true,
): HeifSamples {
  const max = 2 ** bits - 1;
  const data = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgba = pixel(x, y);
      for (let c = 0; c < 4; c++) {
        data[(y * width + x) * 4 + c] = Math.round((rgba[c] ?? 1) * max);
      }
    }
  }
  return { width, height, data, max, transformed };
}

describe('a HEIF file’s boxes', () => {
  it('say the codec and the bits: HEVC’s hvcC, AV1’s av1C, a pixi first', () => {
    for (const bits of [8, 10, 12]) {
      expect(heifInfoOf(heifTestFile({ codec: 'hevc', bits }))).toMatchObject({
        codec: 'hevc',
        bits,
      });
      expect(heifInfoOf(heifTestFile({ codec: 'av1', bits }))).toMatchObject({
        codec: 'av1',
        bits,
      });
    }
    expect(
      heifInfoOf(heifTestFile({ codec: 'hevc', bits: 8, pixi: 10 }))?.bits,
    ).toBe(10);
  });

  it('read a grid’s bits from its tiles, as a phone’s large photos are', () => {
    const file = heifTestFile({ codec: 'hevc', bits: 10, grid: true });
    expect(heifInfoOf(file)).toMatchObject({ codec: 'hevc', bits: 10 });
  });

  it('say the colors: an nclx’s code points and an ICC profile', () => {
    const icc = writeIcc(RGB_SPACES['display-p3']);
    const info = heifInfoOf(
      heifTestFile({ codec: 'av1', bits: 10, cicp: [9, 16, 9], icc }),
    );
    expect(info?.cicp).toEqual({
      primaries: 9,
      transfer: 16,
      matrix: 9,
      fullRange: true,
    });
    expect(info?.icc).toEqual(icc);
  });

  it('list the turns and mirrors in their order', () => {
    const info = heifInfoOf(
      heifTestFile({
        codec: 'av1',
        bits: 10,
        transforms: [{ turn: 1 }, { mirror: 1 }],
      }),
    );
    expect(info?.transforms).toEqual([
      { kind: 'turn', quarters: 1 },
      { kind: 'mirror', axis: 1 },
    ]);
  });

  it('are no HEIF file’s when the brand or the boxes aren’t', () => {
    // A HEIC header with nothing after it, as tests' stand-in photos are.
    const header = new Uint8Array(32);
    header.set([0, 0, 0, 24, ...[...'ftypheic'].map((c) => c.charCodeAt(0))]);
    header.set(
      [...'mif1heic'].map((c) => c.charCodeAt(0)),
      16,
    );
    expect(isHeifFile(header)).toBe(true);
    expect(heifInfoOf(header)).toBeNull();
    expect(heifInfoOf(Uint8Array.of(0x89, 0x50, 0x4e, 0x47))).toBeNull();
    // Cut short inside its boxes: a box runs past the end.
    const file = heifTestFile({ codec: 'hevc', bits: 10 });
    expect(heifInfoOf(file.subarray(0, file.length - 30))).toBeNull();
    // Its picture's data cut off: the boxes before say all.
    expect(heifInfoOf(file.subarray(0, file.length - 4))?.bits).toBe(10);
  });

  it('make a deep one a file the engine reads, an 8-bit one the platform’s', () => {
    expect(openedKindOf(heifTestFile({ codec: 'hevc', bits: 10 }))).toBe(
      'heif',
    );
    expect(openedKindOf(heifTestFile({ codec: 'av1', bits: 12 }))).toBe('heif');
    expect(openedKindOf(heifTestFile({ codec: 'av1', bits: 8 }))).toBeNull();
    // A HEIF file's first 4 bytes alone say nothing.
    expect(
      openedKindOf(heifTestFile({ codec: 'av1', bits: 10 }).subarray(0, 4)),
    ).toBeNull();
  });
});

describe('a HEIF picture at its depth', () => {
  it('keeps 10 and 12 bits’ steps, finer than a byte’s', () => {
    for (const bits of [10, 12]) {
      const info = heifInfoOf(
        heifTestFile({ codec: 'av1', bits, cicp: [1, 13, 6] }),
      );
      if (!info) throw new Error('No info');
      const max = 2 ** bits - 1;
      const ramp = samples(max + 1, 1, bits, (x) => [x / max, x / max, 0, 1]);
      const picture = heifPicture(ramp, info);
      expect(picture.bits).toBe(bits);
      // sRGB: no space to convert from, and the levels as they were.
      expect(picture.space).toBeUndefined();
      const working = toWorkingSpace(picture).data;
      for (let x = 0; x <= max; x++) {
        expect(working[x * 4]).toBeCloseTo(x / max, 6);
      }
    }
  });

  it('brings PQ in as light: 203 cd/m² is white, brighter light past it', () => {
    const info = heifInfoOf(
      heifTestFile({ codec: 'hevc', bits: 10, cicp: [9, 16, 9] }),
    );
    if (!info) throw new Error('No info');
    const white = pqSignal(REFERENCE_WHITE);
    const bright = pqSignal(1000);
    // A decoder's 16-bit samples, for PQ's signal finer than 10 bits.
    const colors = [
      [white, white, white],
      [bright, bright, bright],
      [white, 0, 0],
    ];
    const picture = heifPicture(
      samples(3, 1, 16, (x) => colors[x]),
      info,
    );
    expect(picture.linear).toBe(true);
    const working = toWorkingSpace(picture).data;
    for (let c = 0; c < 3; c++) expect(working[c]).toBeCloseTo(1, 3);
    // 1000 cd/m² is about 4.9 times white's light: past 1, not cut.
    const light = pqLight(bright) / REFERENCE_WHITE;
    expect(light).toBeCloseTo(1000 / 203, 3);
    expect(working[4]).toBeGreaterThan(1.8);
    // BT.2020's red is outside sRGB: below 0 in green and blue.
    expect(working[8]).toBeGreaterThan(1);
    expect(working[9]).toBeLessThan(0);
  });

  it('brings HLG in through BT.2100’s display: 75% is white', () => {
    const info = heifInfoOf(
      heifTestFile({ codec: 'av1', bits: 10, cicp: [9, 18, 9] }),
    );
    if (!info) throw new Error('No info');
    // 0.75 in 10 bits: 767/1023 ≈ 0.7498.
    const picture = heifPicture(
      samples(2, 1, 10, (x) => (x === 0 ? [0.75, 0.75, 0.75] : [1, 1, 1])),
      info,
    );
    const working = toWorkingSpace(picture).data;
    const signal = 767 / 1023;
    const scene = hlgScene(signal);
    const meant = (1000 * scene ** 1.2) / REFERENCE_WHITE;
    for (let c = 0; c < 3; c++) {
      expect(working[c]).toBeGreaterThan(0.99);
      expect(working[c]).toBeLessThan(1.01);
    }
    expect(picture.data[0]).toBeCloseTo(meant, 5);
    // HLG's top: 1000 cd/m², almost five times white.
    expect(picture.data[4]).toBeCloseTo(1000 / REFERENCE_WHITE, 3);
  });

  it('takes an SDR picture’s ICC profile over its nclx; HDR’s nclx over both', () => {
    const icc = writeIcc(RGB_SPACES['display-p3']);
    const pixel = samples(1, 1, 10, () => [0.2, 0.7, 0.3]);
    const sdr = heifInfoOf(
      heifTestFile({ codec: 'hevc', bits: 10, cicp: [1, 13, 6], icc }),
    );
    const hdr = heifInfoOf(
      heifTestFile({ codec: 'hevc', bits: 10, cicp: [9, 16, 9], icc }),
    );
    if (!sdr || !hdr) throw new Error('No info');
    const fromIcc = heifPicture(pixel, sdr);
    expect(fromIcc.profile).toEqual(icc);
    const p3 = toWorkingSpace(fromIcc).data;
    const asSrgb = toWorkingSpace({ ...fromIcc, profile: undefined }).data;
    // Display P3's green is wider than sRGB's.
    expect(p3[1]).not.toBeCloseTo(asSrgb[1], 3);
    const fromNclx = heifPicture(pixel, hdr);
    expect(fromNclx.profile).toBeUndefined();
    expect(fromNclx.linear).toBe(true);
  });

  it('reads named primaries with their SDR curve: Display P3 and BT.709’s camera curve', () => {
    const p3 = heifInfoOf(
      heifTestFile({ codec: 'av1', bits: 10, cicp: [12, 13, 1] }),
    );
    if (!p3) throw new Error('No info');
    const pixel = samples(1, 1, 10, () => [0.2, 0.7, 0.3]);
    const viaNclx = toWorkingSpace(heifPicture(pixel, p3)).data;
    const viaIcc = toWorkingSpace({
      ...heifPicture(pixel, p3),
      space: undefined,
      profile: writeIcc(RGB_SPACES['display-p3']),
    }).data;
    for (let c = 0; c < 3; c++) expect(viaNclx[c]).toBeCloseTo(viaIcc[c], 3);
    // BT.709's transfer: the camera curve undone, lighter than sRGB's mids.
    const bt709 = heifInfoOf(
      heifTestFile({ codec: 'av1', bits: 10, cicp: [1, 1, 1] }),
    );
    if (!bt709) throw new Error('No info');
    const gray = samples(1, 1, 10, () => [0.5, 0.5, 0.5]);
    const level = 512 / 1023;
    const linear = ((level + 0.099) / 1.099) ** (1 / 0.45);
    const out = toWorkingSpace(heifPicture(gray, bt709)).data;
    // That light in sRGB's encoding.
    expect(out[0]).toBeCloseTo(1.055 * linear ** (1 / 2.4) - 0.055, 3);
    expect(out[0]).toBeGreaterThan(0.54);
  });

  it('turns and mirrors as the file says when the decoder didn’t, in their order', () => {
    // 3 × 2, each pixel's red its place: 0 1 2 / 3 4 5.
    const at = (x: number, y: number) => [(y * 3 + x) / 8, 0, 0, 1];
    const reds = (picture: { width: number; data: Float32Array }) =>
      Array.from({ length: picture.data.length / 4 }, (_, p) =>
        Math.round(picture.data[p * 4] * 8),
      );
    const info = (transforms: ({ turn: number } | { mirror: 0 | 1 })[]) => {
      const read = heifInfoOf(
        heifTestFile({ codec: 'av1', bits: 10, transforms }),
      );
      if (!read) throw new Error('No info');
      return read;
    };
    const untouched = samples(3, 2, 10, at, false);
    // A quarter turn anticlockwise: the right column goes to the top.
    const turned = heifPicture(untouched, info([{ turn: 1 }]));
    expect([turned.width, turned.height]).toEqual([2, 3]);
    expect(reds(turned)).toEqual([2, 5, 1, 4, 0, 3]);
    expect(reds(heifPicture(untouched, info([{ turn: 2 }])))).toEqual([
      5, 4, 3, 2, 1, 0,
    ]);
    expect(reds(heifPicture(untouched, info([{ turn: 3 }])))).toEqual([
      3, 0, 4, 1, 5, 2,
    ]);
    // Axis 1 swaps left and right; 0 top and bottom.
    expect(reds(heifPicture(untouched, info([{ mirror: 1 }])))).toEqual([
      2, 1, 0, 5, 4, 3,
    ]);
    expect(reds(heifPicture(untouched, info([{ mirror: 0 }])))).toEqual([
      3, 4, 5, 0, 1, 2,
    ]);
    // Turned, then mirrored left to right.
    expect(
      reds(heifPicture(untouched, info([{ turn: 1 }, { mirror: 1 }]))),
    ).toEqual([5, 2, 4, 1, 3, 0]);
    // libheif applies them itself: left as they come.
    const done = samples(3, 2, 10, at, true);
    expect(reds(heifPicture(done, info([{ turn: 1 }])))).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
  });

  it('opens through the decoder it is given, as the 8-bit engine’s bytes with the file’s bits', async () => {
    const file = heifTestFile({ codec: 'av1', bits: 12, cicp: [1, 13, 6] });
    const asked: number[] = [];
    const decode = async (_bytes: Uint8Array, info: { bits: number }) => {
      asked.push(info.bits);
      return samples(2, 1, 12, (x) => [x, 0.5, 0.25, 1]);
    };
    const read = await openedBytesOf(file, noInflate, {
      heif: decode,
    });
    expect(asked).toEqual([12]);
    expect([read.width, read.height, read.bits]).toEqual([2, 1, 12]);
    expect([...read.data]).toEqual([0, 128, 64, 255, 255, 128, 64, 255]);
    await expect(decodeOpened(file, noInflate)).rejects.toThrow(
      'No decoder for this file',
    );
  });
});
