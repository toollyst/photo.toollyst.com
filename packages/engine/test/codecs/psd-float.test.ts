import { describe, expect, it } from 'vitest';
import { linearSrgbIcc } from '../../src/codecs/float-picture';
import { psdAlphaCount, readPsdPlanes } from '../../src/codecs/psd-channels';
import { psdFacts } from '../../src/codecs/psd-colors';
import { encodePsd as psdBlob } from '../../src/codecs/psd-file';
import {
  readPsdComposite,
  readPsdLayers,
  readPsdProfile,
} from '../../src/codecs/psd-float';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { type LayerSpec, psdFile, type Values } from './psd-made';

/** `encodePsd`'s file as bytes (it is a Blob of its parts). */
const encodePsd = async (...args: Parameters<typeof psdBlob>) =>
  new Uint8Array(await (await psdBlob(...args)).arrayBuffer());

const busy16: Values[] = [0, 1, 2, 3].map(
  (c) => (x, y) => (x * 9001 + y * 333 + c * 20011) & 65535,
);
const light: Values[] = [0, 1, 2].map(
  (c) => (x, y) => Math.fround((x - 2) * 0.61 + y * 0.013 + c * 1.25),
);

describe('Photoshop files at full precision', () => {
  it('reads a 16-bit composite in PackBits within 1/65535, its transparency (in Lr16, colors taken off white) and profile', async () => {
    const icc = writeIcc(RGB_SPACES['display-p3']);
    const empty: LayerSpec = {
      name: 'Layer',
      box: { top: 0, left: 0, bottom: 0, right: 0 },
      channels: [],
    };
    // Opaque in even columns, partly see-through in odd ones.
    const alpha: Values = (x, y) => (x % 2 ? 40000 + y * 999 : 65535);
    // Photoshop stores the colors over white.
    const matted = busy16.slice(0, 3).map(
      (color): Values =>
        (x, y) => {
          const a = alpha(x, y) / 65535;
          return Math.round(
            (color(x, y) / 65535) * a * 65535 + (1 - a) * 65535,
          );
        },
    );
    const file = await psdFile({
      width: 7,
      height: 5,
      depth: 16,
      mode: 3,
      composite: [...matted, alpha],
      rle: true,
      layers: [empty],
      transparency: true,
      block: true,
      icc,
    });
    const picture = readPsdComposite(file);
    expect(picture).toMatchObject({ width: 7, height: 5, bits: 16 });
    expect(picture.linear).toBeUndefined();
    expect(picture.profile).toEqual(icc);
    for (let p = 0; p < 35; p++) {
      const x = p % 7;
      const y = Math.floor(p / 7);
      const a = alpha(x, y) / 65535;
      expect(Math.round(picture.data[p * 4 + 3] * 65535)).toBe(alpha(x, y));
      for (let c = 0; c < 3; c++) {
        const want = busy16[c](x, y) / 65535;
        const got = picture.data[p * 4 + c];
        if (a === 1) expect(Math.round(got * 65535)).toBe(busy16[c](x, y));
        // The colors were rounded over white: back within that step.
        else expect(Math.abs(got - want)).toBeLessThan(1 / 65535 / a);
      }
    }
    // The 8-bit planes see the transparency in Lr16 too.
    expect(psdAlphaCount(file)).toBe(0);
    expect(readPsdPlanes(file)?.transparency).not.toBeNull();
  });

  it('reads a 32-bit composite as linear floats, brighter than white kept', async () => {
    for (const big of [false, true]) {
      const picture = readPsdComposite(
        await psdFile({
          width: 6,
          height: 3,
          depth: 32,
          mode: 3,
          composite: light,
          big,
        }),
      );
      expect(picture.linear).toBe(true);
      expect(picture.bits).toBe(32);
      for (let p = 0; p < 18; p++) {
        const x = p % 6;
        const y = Math.floor(p / 6);
        expect(Array.from(picture.data.subarray(p * 4, p * 4 + 4))).toEqual([
          light[0](x, y),
          light[1](x, y),
          light[2](x, y),
          1,
        ]);
      }
    }
  });

  it('spreads an 8-bit gray composite to R, G and B, and says what it can’t read', async () => {
    const gray = readPsdComposite(
      await psdFile({
        width: 3,
        height: 2,
        depth: 8,
        mode: 1,
        composite: [(x, y) => x * 80 + y],
      }),
    );
    expect(Array.from(gray.data.subarray(4, 8))).toEqual(
      [80 / 255, 80 / 255, 80 / 255, 1].map(Math.fround),
    );
    const short = await psdFile({
      width: 1,
      height: 1,
      depth: 8,
      mode: 4,
      composite: [0, 1].map(() => () => 0),
    });
    expect(() => readPsdComposite(short)).toThrow('color mode');
    expect(() => readPsdComposite(Uint8Array.of(1, 2, 3))).toThrow(
      'not a Photoshop',
    );
  });

  it('reads 16-bit layers from Lr16, every compression, with masks and Unicode names, in PSD and PSB', async () => {
    const box = { top: 2, left: 3, bottom: 6, right: 8 };
    const layers: LayerSpec[] = [
      {
        name: 'Group end',
        box: { top: 0, left: 0, bottom: 0, right: 0 },
        channels: [-1, 0, 1, 2].map((id) => ({
          id,
          compression: 0,
          values: () => 0,
        })),
      },
      {
        name: 'Sky?',
        unicode: 'Sky ☁',
        box,
        channels: [
          { id: -1, compression: 3, values: busy16[3] },
          { id: 0, compression: 0, values: busy16[0] },
          { id: 1, compression: 1, values: busy16[1] },
          { id: 2, compression: 2, values: busy16[2] },
          { id: -2, compression: 3, values: (x, y) => (x * 7001 + y) & 65535 },
          { id: -3, compression: 1, values: (x) => x * 1000 },
        ],
        mask: { top: 1, left: 1, bottom: 4, right: 5, outside: 1 },
        realMask: { top: 0, left: 0, bottom: 2, right: 9, outside: 0 },
      },
    ];
    for (const big of [false, true]) {
      const file = await psdFile({
        width: 10,
        height: 8,
        depth: 16,
        mode: 3,
        composite: busy16.slice(0, 3),
        layers,
        block: true,
        big,
      });
      const [end, sky] = await readPsdLayers(file);
      expect(end).toMatchObject({
        name: 'Group end',
        picture: null,
        mask: null,
      });
      expect(sky.name).toBe('Sky ☁');
      expect([sky.left, sky.top]).toEqual([3, 2]);
      const picture = sky.picture;
      expect(picture).toMatchObject({ width: 5, height: 4, bits: 16 });
      for (let p = 0; p < 20; p++) {
        const order = [0, 1, 2, 3];
        for (const c of order) {
          expect(Math.round((picture?.data[p * 4 + c] ?? -1) * 65535)).toBe(
            busy16[c](p % 5, Math.floor(p / 5)),
          );
        }
      }
      expect(sky.mask).toMatchObject({
        left: 1,
        top: 1,
        width: 4,
        height: 3,
        outside: 1,
      });
      expect(Math.round((sky.mask?.data[5] ?? -1) * 65535)).toBe(
        (1 * 7001 + 1) & 65535,
      );
      expect(sky.realMask).toMatchObject({ width: 9, height: 2, outside: 0 });
      expect(Math.round((sky.realMask?.data[3] ?? -1) * 65535)).toBe(3000);
    }
  });

  it('reads 32-bit layers from Lr32 with the floating-point prediction, and 8-bit layers in the layer info', async () => {
    const box = { top: 0, left: 0, bottom: 3, right: 4 };
    const deep = await readPsdLayers(
      await psdFile({
        width: 4,
        height: 3,
        depth: 32,
        mode: 3,
        composite: light,
        block: true,
        layers: [
          {
            name: 'Light',
            box,
            channels: [0, 1, 2].map((id) => ({
              id,
              compression: 3,
              values: light[id],
            })),
          },
        ],
      }),
    );
    const picture = deep[0].picture;
    expect(picture?.linear).toBe(true);
    for (let p = 0; p < 12; p++) {
      const x = p % 4;
      const y = Math.floor(p / 4);
      expect(
        Array.from(picture?.data.subarray(p * 4, p * 4 + 4) ?? []),
      ).toEqual([light[0](x, y), light[1](x, y), light[2](x, y), 1]);
    }
    const eight = await readPsdLayers(
      await psdFile({
        width: 4,
        height: 3,
        depth: 8,
        mode: 1,
        composite: [() => 0],
        layers: [
          {
            name: 'Ink',
            box,
            channels: [
              { id: 0, compression: 3, values: (x, y) => x * 60 + y },
              { id: -1, compression: 1, values: () => 128 },
            ],
          },
        ],
      }),
    );
    const ink = eight[0].picture;
    expect(Array.from(ink?.data.subarray(4, 8) ?? [])).toEqual(
      [60 / 255, 60 / 255, 60 / 255, 128 / 255].map(Math.fround),
    );
  });
});

describe('a Photoshop file’s header', () => {
  it('says its bits a channel and its profile without reading its pixels', async () => {
    const picture = { width: 2, height: 1, data: new Float32Array(8).fill(1) };
    const icc = writeIcc(RGB_SPACES['adobe-rgb']);
    for (const depth of [8, 16, 32] as const) {
      const file = await encodePsd(picture, { depth, icc });
      expect(psdFacts(file)?.depth).toBe(depth);
      expect(readPsdProfile(file)).toEqual(icc);
    }
    // 32 bits of linear light, no profile given: Photoshop's linear sRGB.
    expect(readPsdProfile(await encodePsd(picture, { depth: 32 }))).toEqual(
      linearSrgbIcc(),
    );
    expect(psdFacts(Uint8Array.of(1, 2, 3))).toBeNull();
    expect(readPsdProfile(Uint8Array.of(1, 2, 3))).toBeUndefined();
  });
});
