import { describe, expect, it } from 'vitest';

import { decodeJp2 } from '../../src/codecs/jp2-file';
import { decodeOpened, openedKindOf } from '../../src/codecs/opened-file';
import { decodeTga } from '../../src/codecs/tga-read';

const noInflate = async () => new Uint8Array();

/** A Targa file: its header, then what comes after it. */
const tga = (
  {
    kind = 2,
    depth = 24,
    width = 2,
    height = 2,
    turns = 0,
    alpha = 0,
    map = [] as number[],
    mapDepth = 24,
  },
  body: number[],
) =>
  Uint8Array.from([
    3,
    map.length ? 1 : 0,
    kind,
    ...[0, 0, map.length / (mapDepth / 8), 0, map.length ? mapDepth : 0],
    ...[0, 0, 0, 0, width, 0, height, 0, depth, turns | alpha],
    ...[1, 2, 3],
    ...map,
    ...body,
  ]);

const bytes = (data: Float32Array) => [...data].map((v) => Math.round(v * 255));
const RED = [0, 0, 255];
const GREEN = [0, 255, 0];
const BLUE = [255, 0, 0];
const GRAY = [9, 9, 9];

describe('Targa', () => {
  const colors = (file: Uint8Array) => {
    const all = bytes(decodeTga(file).data);
    return [0, 1, 2, 3].map((n) => all.slice(n * 4, n * 4 + 3).join());
  };
  const [red, green, blue, gray] = ['255,0,0', '0,255,0', '0,0,255', '9,9,9'];

  it('starts at the corner it says, the lowest left unless it does', () => {
    const body = [...RED, ...GREEN, ...BLUE, ...GRAY];
    expect(colors(tga({}, body))).toEqual([blue, gray, red, green]);
    expect(colors(tga({ turns: 32 }, body))).toEqual([red, green, blue, gray]);
    expect(colors(tga({ turns: 48 }, body))).toEqual([green, red, gray, blue]);
  });

  it('packed, goes on over the ends of rows', () => {
    const packed = [0x82, ...RED, 0, ...BLUE];
    expect(colors(tga({ kind: 10, turns: 32 }, packed))).toEqual([
      red,
      red,
      red,
      blue,
    ]);
    expect(() => decodeTga(tga({ kind: 10 }, []))).toThrow('too early');
  });

  it('a color map, gray, and five bits a color', () => {
    expect(
      colors(
        tga(
          { kind: 1, depth: 8, turns: 32, map: [...RED, ...GREEN] },
          [0, 1, 1, 0],
        ),
      ),
    ).toEqual([red, green, green, red]);
    expect(
      colors(tga({ kind: 3, depth: 8, turns: 32 }, [9, 0, 255, 9])),
    ).toEqual([gray, '0,0,0', '255,255,255', gray]);
    const five = (r: number, g: number, b: number) => {
      const n = (r << 10) | (g << 5) | b;
      return [n & 255, n >> 8];
    };
    expect(
      colors(
        tga({ depth: 16, turns: 32 }, [
          ...five(31, 0, 0),
          ...five(0, 31, 0),
          ...five(0, 0, 31),
          ...five(0, 0, 0),
        ]),
      ),
    ).toEqual([red, green, blue, '0,0,0']);
  });

  it('alpha shows, but one that is empty all over is none', () => {
    const body = (a: number) => [
      ...[...RED, a],
      ...[...RED, 0],
      ...[...RED, 0],
      ...[...RED, 0],
    ];
    const alphas = (file: Uint8Array) =>
      bytes(decodeTga(file).data).filter((_, i) => i % 4 === 3);
    const look = { depth: 32, alpha: 8, turns: 32 };
    expect(alphas(tga(look, body(128)))).toEqual([128, 0, 0, 0]);
    expect(alphas(tga(look, body(0)))).toEqual([255, 255, 255, 255]);
    expect(alphas(tga({ ...look, alpha: 0 }, body(128)))[0]).toBe(255);
  });
});

describe('JPEG 2000', () => {
  const box = (type: string, body: number[]) => [
    ...[0, 0, 0, body.length + 8],
    ...[...type].map((c) => c.charCodeAt(0)),
    ...body,
  ];
  const jp2 = (...header: number[][]) =>
    Uint8Array.from([
      ...box('jP  ', [0x0d, 0x0a, 0x87, 0x0a]),
      ...box('jp2h', header.flat()),
      ...box('jp2c', [0xff, 0x4f]),
    ]);
  const samples =
    (channels: number, data: number[], bits = 8) =>
    async () => ({
      width: 1,
      height: 1,
      channels,
      bits,
      signed: false,
      data,
    });

  it('is what its boxes say: luma and chroma, alpha, a profile', async () => {
    const luma = await decodeJp2(
      jp2(box('colr', [1, 0, 0, 0, 0, 0, 18])),
      samples(3, [76, 85, 255]),
    );
    expect(luma.data[0]).toBeCloseTo(1, 1);
    expect(luma.data[2]).toBeCloseTo(0, 1);
    const clear = await decodeJp2(
      jp2(box('cdef', [0, 1, 0, 1, 0, 1, 0, 0])),
      samples(2, [255, 51]),
    );
    expect(bytes(clear.data)).toEqual([255, 255, 255, 51]);
    const own = await decodeJp2(
      jp2(box('colr', [2, 0, 0, 7, 8, 9])),
      samples(3, [65535, 0, 32768], 16),
    );
    expect([...(own.profile ?? [])]).toEqual([7, 8, 9]);
    expect(own.bits).toBe(16);
  });
});

describe('which file it is', () => {
  it('is known by its start, and no other is taken for a Targa', () => {
    const start = (...all: number[]) =>
      Uint8Array.from([...all, ...new Array(40).fill(0)]);
    expect(openedKindOf(start(0xff, 0x0a))).toBe('jxl');
    expect(
      openedKindOf(start(0, 0, 0, 12, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a)),
    ).toBe('jxl');
    expect(openedKindOf(start(0xff, 0x4f, 0xff, 0x51))).toBe('jp2');
    expect(openedKindOf(tga({}, []))).toBe('tga');
    for (const other of [
      start(0xff, 0xd8, 0xff, 0xe0),
      start(0x89, 0x50, 0x4e, 0x47),
      start(0x42, 0x4d, 2),
      start(0x47, 0x49, 0x46, 0x38),
      start(0x52, 0x49, 0x46, 0x46),
      start(),
    ]) {
      expect(openedKindOf(other)).toBeNull();
    }
  });

  it('one whose decoder isn’t here says so', async () => {
    await expect(
      decodeOpened(Uint8Array.of(0xff, 0x0a, 0, 0), noInflate),
    ).rejects.toThrow('No decoder');
  });
});
