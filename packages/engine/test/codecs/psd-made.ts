import { packBitsEncode } from '../../src/codecs/packbits';
import { deflate } from './png-file';

/*
 * Photoshop files written by hand in the test: 8, 16 or 32 bits, PSD or
 * PSB, the layers in the layer info or (16 and 32 bits, as Photoshop
 * writes them) in an Lr16 / Lr32 block, every channel compression.
 */

export type Values = (x: number, y: number) => number;

type Box = { top: number; left: number; bottom: number; right: number };

export type LayerSpec = {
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
  depth: 1 | 8 | 16 | 32;
  /** 0 bitmap, 1 gray, 2 indexed, 3 RGB, 4 CMYK, 7 multichannel, 8 duotone, 9 Lab. */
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
  /** An indexed file's colors: 256 reds, greens, blues. */
  palette?: Uint8Array;
  /** Image resources, by their number. */
  resources?: Record<number, ArrayLike<number>>;
  /** A block of this name after the layers, with nothing in it (`Mt16`: the picture keeps transparency). */
  after?: string;
};

export class Bytes {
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
  const row = new Uint8Array(Math.ceil((width * depth) / 8));
  const view = new DataView(row.buffer);
  for (let x = 0; x < width; x++) {
    const v = values(x, y);
    if (depth === 1) row[x >> 3] |= v << (7 - (x & 7));
    else if (depth === 8) row[x] = v;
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

export async function psdFile(spec: PsdSpec): Promise<Uint8Array> {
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
  out.u32(spec.palette?.length ?? 0); // color mode data
  out.add(spec.palette ?? []);
  const resources = new Bytes();
  const blocks = { ...spec.resources, ...(spec.icc && { 1039: spec.icc }) };
  for (const [id, data] of Object.entries(blocks)) {
    resources.text('8BIM');
    resources.u16(Number(id));
    resources.u8(0, 0);
    resources.u32(data.length);
    resources.add(data);
    if (data.length & 1) resources.u8(0);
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
  if (spec.after) {
    if (!spec.layers) {
      section.len(0, big);
      section.u32(0);
    }
    section.text(`8BIM${spec.after}`);
    section.len(0, big);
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
