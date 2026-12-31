import { describe, expect, it } from 'vitest';

import { packBitsDecode, packBitsEncode } from '../../src/codecs/packbits';
import {
  psdAlphaCount,
  readPsdPlanes,
  withPsdChannels,
} from '../../src/codecs/psd-channels';
import { toLinear } from '../../src/core/color/color-space';

const W = 5;
const H = 3;

const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];

/** A plane W × H: `value(x, y)` a pixel. */
const plane = (value: (x: number, y: number) => number) =>
  Uint8Array.from({ length: W * H }, (_, p) => value(p % W, Math.floor(p / W)));

const RED = plane(() => 200);
const GREEN = plane((x) => x * 40);
const BLUE = plane((_, y) => y * 100);

/**
 * A small RGB Photoshop file: raw or PackBits, `layers` counted (negative:
 * the first extra plane is transparency), its planes in `extra` after RGB.
 */
function psd({
  rle = false,
  layers = 0,
  extra = [] as Uint8Array[],
  depth = 8,
  floats = undefined as Map<Uint8Array, number[]> | undefined,
} = {}) {
  const planes = [RED, GREEN, BLUE, ...extra];
  const rows = planes.flatMap((p) =>
    Array.from({ length: H }, (_, y) => {
      const row = p.subarray(y * W, (y + 1) * W);
      if (depth === 32) {
        // Floats, big-endian: colors in linear light, as Photoshop keeps
        // them at 32 bits; the other channels as they are.
        const out = new Uint8Array(W * 4);
        const view = new DataView(out.buffer);
        const color = planes.indexOf(p) < 3;
        row.forEach((v, x) => {
          view.setFloat32(
            x * 4,
            floats?.get(p)?.[y * W + x] ??
              (color ? toLinear(v / 255) : v / 255),
          );
        });
        return out;
      }
      return depth === 16
        ? Uint8Array.from([...row].flatMap((v) => [v, 0]))
        : row;
    }),
  );
  const image = rle
    ? [
        ...u16(1),
        ...rows.flatMap((row) => u16(packBitsEncode(row).length)),
        ...rows.flatMap((row) => [...packBitsEncode(row)]),
      ]
    : [...u16(0), ...rows.flatMap((row) => [...row])];
  const layerInfo = layers ? [...u32(2), ...u16(layers & 0xffff)] : [];
  return Uint8Array.from([
    ...[0x38, 0x42, 0x50, 0x53],
    ...u16(1),
    0,
    0,
    0,
    0,
    0,
    0,
    ...u16(planes.length),
    ...u32(H),
    ...u32(W),
    ...u16(depth),
    ...u16(3),
    ...u32(0),
    ...u32(0),
    ...u32(layerInfo.length),
    ...layerInfo,
    ...image,
  ]);
}

describe('PackBits', () => {
  it('codes runs and plain bytes, and reads them back', () => {
    const row = Uint8Array.from([
      1,
      1,
      1,
      1,
      2,
      3,
      4,
      4,
      5,
      ...Array(300).fill(9),
    ]);
    const packed = packBitsEncode(row);
    expect(packed.length).toBeLessThan(row.length / 10);
    expect([...packBitsDecode(packed, row.length)]).toEqual([...row]);
    const plain = Uint8Array.from({ length: 300 }, (_, k) => k % 7);
    expect([...packBitsDecode(packBitsEncode(plain), 300)]).toEqual([...plain]);
  });
});

describe('a Photoshop file’s channels', () => {
  const mask = plane((x) => (x < 2 ? 255 : 0));
  const soft = plane((_, y) => y * 120);

  it('adds channels to a file, named, and reads them back, raw or PackBits', () => {
    for (const rle of [false, true]) {
      const file = withPsdChannels(psd({ rle }), [
        { name: 'Sky', data: mask },
        { name: 'Ü soft', data: soft },
      ]);
      const read = readPsdPlanes(file);
      expect(read?.color.map((p) => [...p])).toEqual(
        [RED, GREEN, BLUE].map((p) => [...p]),
      );
      expect(read?.transparency).toBeNull();
      expect(read?.alphas.map((a) => a.name)).toEqual(['Sky', 'Ü soft']);
      expect([...(read?.alphas[0].data ?? [])]).toEqual([...mask]);
      expect([...(read?.alphas[1].data ?? [])]).toEqual([...soft]);
      expect(psdAlphaCount(file)).toBe(2);
    }
  });

  it('keeps the transparency of a file with layers apart, and adds after it', () => {
    const clear = plane(() => 128);
    const file = withPsdChannels(
      psd({ rle: true, layers: -1, extra: [clear] }),
      [{ name: 'Cut', data: mask }],
    );
    const read = readPsdPlanes(file);
    expect([...(read?.transparency ?? [])]).toEqual([...clear]);
    expect(read?.alphas.map((a) => a.name)).toEqual(['Cut']);
    expect([...(read?.alphas[0].data ?? [])]).toEqual([...mask]);
  });

  it('names channels a file has without names, and reads 16 bits', () => {
    const file = psd({ extra: [soft], depth: 16 });
    const read = readPsdPlanes(file);
    expect(read?.alphas).toEqual([{ name: 'Alpha 1', data: soft }]);
    const more = readPsdPlanes(
      withPsdChannels(file, [{ name: 'B', data: mask }]),
    );
    expect(more?.alphas.map((a) => a.name)).toEqual(['Alpha 1', 'B']);
    expect([...(more?.alphas[1].data ?? [])]).toEqual([...mask]);
  });

  it('reads 32 bits: alpha channels and transparency as they are, colors from linear light', () => {
    for (const rle of [false, true]) {
      const clear = plane(() => 64);
      const read = readPsdPlanes(
        psd({ rle, layers: -1, extra: [clear, soft, mask], depth: 32 }),
      );
      expect(read?.color.map((p) => [...p])).toEqual(
        [RED, GREEN, BLUE].map((p) => [...p]),
      );
      expect([...(read?.transparency ?? [])]).toEqual([...clear]);
      expect(read?.alphas.map((a) => a.name)).toEqual(['Alpha 1', 'Alpha 2']);
      expect([...(read?.alphas[0].data ?? [])]).toEqual([...soft]);
      expect([...(read?.alphas[1].data ?? [])]).toEqual([...mask]);
    }
    // Past 0–1 a selection is all or nothing; between, the nearest level.
    const odd = plane(() => 0);
    const values = [1.5, -0.2, 0.5, 0.25, 1 / 510, Number.NaN];
    const read = readPsdPlanes(
      psd({
        extra: [odd],
        depth: 32,
        floats: new Map([[odd, values]]),
      }),
    );
    expect([...(read?.alphas[0].data ?? [])].slice(0, values.length)).toEqual([
      255, 0, 128, 64, 1, 0,
    ]);
  });

  it('turns away what is not a Photoshop file or not its size', () => {
    expect(readPsdPlanes(Uint8Array.from([1, 2, 3]))).toBeNull();
    expect(() =>
      withPsdChannels(psd(), [{ name: 'x', data: new Uint8Array(3) }]),
    ).toThrow();
  });
});
