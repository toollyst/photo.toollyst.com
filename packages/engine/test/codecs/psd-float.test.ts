import { describe, expect, it } from 'vitest';
import { linearSrgbIcc } from '../../src/codecs/float-picture';
import { packBitsEncode } from '../../src/codecs/packbits';
import {
  psdAlphaCount,
  psdDepth,
  readPsdPlanes,
} from '../../src/codecs/psd-channels';
import { encodePsd as psdBlob } from '../../src/codecs/psd-file';
import {
  readPsdComposite,
  readPsdLayers,
  readPsdProfile,
} from '../../src/codecs/psd-float';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { deflate } from './png-file';

/** `encodePsd`'s file as bytes (it is a Blob of its parts). */
const encodePsd = async (...args: Parameters<typeof psdBlob>) =>
  new Uint8Array(await (await psdBlob(...args)).arrayBuffer());

/*
 * Photoshop files written by hand in the test: 8, 16 or 32 bits, PSD or
 * PSB, the layers in the layer info or (16 and 32 bits, as Photoshop
 * writes them) in an Lr16 / Lr32 block, every channel compression.
 */

type Values = (x: number, y: number) => number;

type Box = { top: number; left: number; bottom: number; right: number };

type LayerSpec = {
  name: string;
  unicode?: string;
  box: Box;
  /** id → compression (0 raw, 1 RLE, 2 ZIP, 3 ZIP with prediction) and stored values. */
  channels: { id: number; compression: number; values: Values }[];
  mask?: Box & { outside: number };
  realMask?: Box & { outside: number };
};

type PsdSpec = {
  width: number;
  height: number;
  depth: 8 | 16 | 32;
  /** 1 gray, 3 RGB, 4 CMYK. */
  mode: number;
  big?: boolean;
  /** The composite's channels, stored values. */
  composite: Values[];
  rle?: boolean;
  layers?: LayerSpec[];
  /** Layer count negative: the first extra composite channel is transparency. */
  transparency?: boolean;
  /** The layers in an Lr16 / Lr32 block (16 and 32 bits). */
  block?: boolean;
  icc?: Uint8Array;
};

class Bytes {
  out: number[] = [];
  u8(...v: number[]) {
    this.out.push(...v.map((n) => n & 255));
  }
  u16(v: number) {
    this.u8(v >> 8, v);
  }
  u32(v: number) {
    this.u8(v >>> 24, v >>> 16, v >>> 8, v);
  }
  u64(v: number) {
    this.u32(Math.floor(v / 2 ** 32));
    this.u32(v >>> 0);
  }
  len(v: number, wide: boolean) {
    if (wide) this.u64(v);
    else this.u32(v);
  }
  text(s: string) {
    for (const c of s) this.u8(c.charCodeAt(0));
  }
  add(bytes: ArrayLike<number>) {
    for (let i = 0; i < bytes.length; i++) this.out.push(bytes[i]);
  }
  get length() {
    return this.out.length;
  }
}

/** One row of stored values as big-endian bytes. */
function rowOf(values: Values, y: number, width: number, depth: number) {
  const row = new Uint8Array((width * depth) / 8);
  const view = new DataView(row.buffer);
  for (let x = 0; x < width; x++) {
    const v = values(x, y);
    if (depth === 8) row[x] = v;
    else if (depth === 16) view.setUint16(x * 2, v);
    else view.setFloat32(x * 4, v);
  }
  return row;
}

/** A channel's data as the file keeps it: compression, then the bytes. */
async function channelBytes(
  values: Values,
  compression: number,
  width: number,
  height: number,
  depth: number,
  big: boolean,
) {
  const out = new Bytes();
  out.u16(compression);
  const rows = Array.from({ length: height }, (_, y) =>
    rowOf(values, y, width, depth),
  );
  if (compression === 1) {
    const packed = rows.map(packBitsEncode);
    for (const p of packed) {
      if (big) out.u32(p.length);
      else out.u16(p.length);
    }
    for (const p of packed) out.add(p);
    return out.out;
  }
  if (compression === 3) {
    for (const row of rows) {
      if (depth === 32) {
        // Bytes split into planes, then each the step from the one before.
        const planes = new Uint8Array(row.length);
        for (let x = 0; x < width; x++) {
          for (let b = 0; b < 4; b++) planes[b * width + x] = row[x * 4 + b];
        }
        for (let i = planes.length - 1; i > 0; i--) {
          planes[i] = (planes[i] - planes[i - 1]) & 255;
        }
        row.set(planes);
      } else if (depth === 16) {
        const view = new DataView(row.buffer);
        for (let x = width - 1; x > 0; x--) {
          view.setUint16(
            x * 2,
            (view.getUint16(x * 2) - view.getUint16(x * 2 - 2)) & 65535,
          );
        }
      } else {
        for (let x = width - 1; x > 0; x--)
          row[x] = (row[x] - row[x - 1]) & 255;
      }
    }
  }
  const raw = Uint8Array.from(rows.flatMap((r) => [...r]));
  out.add(compression >= 2 ? await deflate(raw) : raw);
  return out.out;
}

async function layerInfo(spec: PsdSpec, layers: LayerSpec[]) {
  const big = !!spec.big;
  const out = new Bytes();
  out.u16((spec.transparency ? -layers.length : layers.length) & 65535);
  const data: number[][][] = [];
  for (const layer of layers) {
    const { box } = layer;
    const channels = await Promise.all(
      layer.channels.map(({ id, compression, values }) => {
        const own = id === -2 ? layer.mask : id === -3 ? layer.realMask : box;
        const b = own ?? box;
        return channelBytes(
          values,
          compression,
          b.right - b.left,
          b.bottom - b.top,
          spec.depth,
          big,
        );
      }),
    );
    data.push(channels);
    for (const v of [box.top, box.left, box.bottom, box.right]) out.u32(v);
    out.u16(layer.channels.length);
    layer.channels.forEach(({ id }, k) => {
      out.u16(id & 65535);
      out.len(channels[k].length, big);
    });
    out.text('8BIMnorm');
    out.u8(255, 0, 0, 0);
    const extra = new Bytes();
    const mask = new Bytes();
    if (layer.mask) {
      const m = layer.mask;
      for (const v of [m.top, m.left, m.bottom, m.right]) mask.u32(v);
      mask.u8(m.outside * 255, 0);
      if (layer.realMask) {
        const r = layer.realMask;
        mask.u8(0, r.outside * 255);
        for (const v of [r.top, r.left, r.bottom, r.right]) mask.u32(v);
      } else mask.u8(0, 0);
    }
    extra.u32(mask.length);
    extra.add(mask.out);
    extra.u32(0); // blending ranges
    // The name: a Pascal string padded to 4.
    const name = layer.name.slice(0, 255);
    const nameAt = extra.length;
    extra.u8(name.length);
    extra.text(name);
    while ((extra.length - nameAt) % 4) extra.u8(0);
    if (layer.unicode) {
      const chars = [...layer.unicode].map((c) => c.charCodeAt(0));
      const body = new Bytes();
      body.u32(chars.length);
      for (const c of chars) body.u16(c);
      while (body.length % 4) body.u8(0);
      extra.text('8BIMluni');
      extra.u32(body.length);
      extra.add(body.out);
    }
    out.u32(extra.length);
    out.add(extra.out);
  }
  for (const channels of data) for (const c of channels) out.add(c);
  while (out.length % 4) out.u8(0);
  return out.out;
}

async function psdFile(spec: PsdSpec): Promise<Uint8Array> {
  const big = !!spec.big;
  const { width, height, depth, mode } = spec;
  const out = new Bytes();
  out.text('8BPS');
  out.u16(big ? 2 : 1);
  out.u8(0, 0, 0, 0, 0, 0);
  out.u16(spec.composite.length);
  out.u32(height);
  out.u32(width);
  out.u16(depth);
  out.u16(mode);
  out.u32(0); // color mode data
  const resources = new Bytes();
  if (spec.icc) {
    resources.text('8BIM');
    resources.u16(1039);
    resources.u8(0, 0);
    resources.u32(spec.icc.length);
    resources.add(spec.icc);
    if (spec.icc.length & 1) resources.u8(0);
  }
  out.u32(resources.length);
  out.add(resources.out);
  const section = new Bytes();
  if (spec.layers) {
    const info = await layerInfo(spec, spec.layers);
    if (spec.block) {
      section.len(0, big); // the layer info's own part, empty
      section.u32(0); // global layer mask info
      section.text(`8BIMLr${depth}`);
      section.len(info.length, big);
      section.add(info);
    } else {
      section.len(info.length, big);
      section.add(info);
      section.u32(0);
    }
  }
  out.len(section.length, big);
  out.add(section.out);
  out.u16(spec.rle ? 1 : 0);
  const rows = spec.composite.flatMap((values) =>
    Array.from({ length: height }, (_, y) => rowOf(values, y, width, depth)),
  );
  if (spec.rle) {
    const packed = rows.map(packBitsEncode);
    for (const p of packed) {
      if (big) out.u32(p.length);
      else out.u16(p.length);
    }
    for (const p of packed) out.add(p);
  } else for (const row of rows) out.add(row);
  return Uint8Array.from(out.out);
}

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
    const cmyk = await psdFile({
      width: 1,
      height: 1,
      depth: 8,
      mode: 4,
      composite: [0, 1, 2, 3].map(() => () => 0),
    });
    expect(() => readPsdComposite(cmyk)).toThrow('color mode');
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
      expect(psdDepth(file)).toBe(depth);
      expect(readPsdProfile(file)).toEqual(icc);
    }
    // 32 bits of linear light, no profile given: Photoshop's linear sRGB.
    expect(readPsdProfile(await encodePsd(picture, { depth: 32 }))).toEqual(
      linearSrgbIcc(),
    );
    expect(psdDepth(Uint8Array.of(1, 2, 3))).toBeNull();
    expect(readPsdProfile(Uint8Array.of(1, 2, 3))).toBeUndefined();
  });
});
