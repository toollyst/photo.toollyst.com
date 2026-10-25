import { type Deflate, deflate } from './deflate';
import { dither8 } from './dither';
import {
  type FloatPicture,
  type FloatTransfer,
  floatSamples,
  isOpaque,
  linearSrgbIcc,
  predictFloatRow,
  sample16,
} from './float-picture';
import { packBitsEncode } from './packbits';

/*
 * A Photoshop file of the float picture at 8, 16 or 32 bits a channel,
 * as a PSD or, past 30,000 px a side (up to Photoshop's 300,000), the large
 * document format PSB: RGB, the picture drawn together as the file's own
 * image, and pixel layers (name, place, opacity, blend mode, hidden,
 * clipped) when given. What a document says beyond pixels (effects, masks,
 * smart objects, text, groups) is ag-psd's, which writes 8 bits only; this
 * is the file for the bits it can't write.
 *
 * Kept as Photoshop keeps them:
 * - Samples big-endian; 16 bits are 0–65535, 32 bits are floats of linear
 *   light (Photoshop's 32-bit mode) with a linear sRGB profile unless
 *   asked otherwise; 8 bits are dithered.
 * - At 16 and 32 bits the layers sit in the "Lr16"/"Lr32" block, the
 *   layer info itself empty.
 * - Layer channels RLE (PackBits) at 8 bits, ZIP with prediction at 16
 *   and 32; the file's own image RLE at 8 bits, raw deeper (RLE barely
 *   shrinks deep photos, and raw is what every reader reads).
 * - With anything see-through the own image has a fourth channel, its
 *   transparency (the layer count negative), and its colors are matted
 *   against white; with no layers given then, the picture is one layer.
 * Pure but for the platform's CompressionStream, unless `pack` is given.
 */

export type PsdLayerToWrite = {
  /** The layer's name in the Layers panel. */
  name: string;
  /** Its pixels, its own size, straight alpha. */
  picture: FloatPicture;
  /** Where its top left sits in the document, pixels. */
  left: number;
  top: number;
  /** 0–1; 1 when not given. */
  opacity?: number;
  /** Photoshop's four-letter blend mode key ('norm', 'mul ', 'scrn' …); 'norm' when not given. */
  blend?: string;
  hidden?: boolean;
  /** Clipped to the layer under it. */
  clipping?: boolean;
  /** Its layer id ("lyid"), unique in the file, as Photoshop gives every layer. */
  id?: number;
};

export type PsdOptions = {
  /** Bits a channel. */
  depth: 8 | 16 | 32;
  /** Pixel layers, the bottom one first (the file's order). */
  layers?: readonly PsdLayerToWrite[];
  /** PSB, the large document format. On its own past 30,000 px a side. */
  big?: boolean;
  /** RLE or ZIP as Photoshop does (the default), or none. */
  compression?: 'compressed' | 'none';
  dpi?: number;
  /** The ICC profile the samples are in; at 32 bits linear, a linear sRGB one when not given. */
  icc?: Uint8Array;
  /** At 32 bits: linear light (the default) or the samples as given. */
  transfer?: FloatTransfer;
  /** Deflates the ZIP channels (the platform's by default; a window gives the file workers'). */
  pack?: Deflate;
};

/** Photoshop's limits: a PSD's side, a PSB's. */
const PSD_SIDE = 30000;
const PSB_SIDE = 300000;

/** Bytes written in order: numbers big-endian, big parts kept as they are until the end. */
class Writer {
  private parts: Uint8Array[] = [];
  length = 0;
  push(bytes: Uint8Array) {
    this.parts.push(bytes);
    this.length += bytes.length;
  }
  private number(size: number, set: (view: DataView) => void) {
    const bytes = new Uint8Array(size);
    set(new DataView(bytes.buffer));
    this.push(bytes);
  }
  u8(value: number) {
    this.push(Uint8Array.of(value));
  }
  u16(value: number) {
    this.number(2, (v) => v.setUint16(0, value));
  }
  i16(value: number) {
    this.number(2, (v) => v.setInt16(0, value));
  }
  u32(value: number) {
    this.number(4, (v) => v.setUint32(0, value));
  }
  i32(value: number) {
    this.number(4, (v) => v.setInt32(0, value));
  }
  /** A length: 4 bytes, or 8 in a PSB where the format says so. */
  size(value: number, big: boolean) {
    if (big) this.number(8, (v) => v.setBigUint64(0, BigInt(value)));
    else this.u32(value);
  }
  text(value: string) {
    this.push(Uint8Array.from(value, (c) => c.charCodeAt(0)));
  }
  pad(multiple: number) {
    const missing = (multiple - (this.length % multiple)) % multiple;
    if (missing) this.push(new Uint8Array(missing));
  }
  append(other: Writer) {
    for (const part of other.parts) this.push(part);
  }
  bytes(): Uint8Array {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

/** A picture's samples at the file's depth: bytes dithered at 8, else floats (cut at 16). */
type Samples = {
  width: number;
  height: number;
  depth: 8 | 16 | 32;
  data: Uint8ClampedArray | Float32Array;
};

function samplesOf(
  picture: FloatPicture,
  depth: 8 | 16 | 32,
  transfer: FloatTransfer,
  matte: boolean,
): Samples {
  const { width, height } = picture;
  let data = depth === 32 ? floatSamples(picture, transfer) : picture.data;
  if (matte) {
    // Photoshop's own image of a see-through document: colors over white.
    data = data === picture.data ? data.slice() : data;
    for (let i = 0; i < data.length; i += 4) {
      const a = Math.min(1, Math.max(0, data[i + 3]));
      for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * a + 1 - a;
    }
  }
  if (depth === 8) {
    return { width, height, depth, data: dither8({ data, width, height }) };
  }
  return { width, height, depth, data };
}

const word = new Float32Array(1);
const wordBits = new Uint32Array(word.buffer);

/** Channel `c` (0–3: R, G, B, alpha) of row `y` as the file's big-endian bytes. */
function rowOf(s: Samples, c: number, y: number): Uint8Array {
  const { width, depth, data } = s;
  const out = new Uint8Array(width * (depth / 8));
  let p = y * width * 4 + c;
  for (let x = 0; x < width; x++, p += 4) {
    if (depth === 8) out[x] = data[p];
    else if (depth === 16) {
      const v = sample16(data[p]);
      out[x * 2] = v >> 8;
      out[x * 2 + 1] = v & 255;
    } else {
      word[0] = data[p];
      const b = wordBits[0];
      out[x * 4] = b >>> 24;
      out[x * 4 + 1] = (b >>> 16) & 255;
      out[x * 4 + 2] = (b >>> 8) & 255;
      out[x * 4 + 3] = b & 255;
    }
  }
  return out;
}

/** RLE rows' byte counts: 2 bytes each, 4 in a PSB. */
function counts(w: Writer, rows: readonly Uint8Array[], big: boolean) {
  for (const row of rows) {
    if (big) w.u32(row.length);
    else w.u16(row.length);
  }
}

/** 0 raw, 1 RLE, 3 ZIP with prediction. */
type Method = 0 | 1 | 3;

/** One layer channel as the file holds it: its compression, then its data. */
async function layerChannel(
  s: Samples,
  c: number,
  method: Method,
  big: boolean,
  pack: Deflate,
): Promise<Writer> {
  const w = new Writer();
  const { width, height } = s;
  const used: Method = width && height ? method : 0;
  w.u16(used);
  if (used === 0) {
    for (let y = 0; y < height; y++) w.push(rowOf(s, c, y));
  } else if (used === 1) {
    const rows = Array.from({ length: height }, (_, y) =>
      packBitsEncode(rowOf(s, c, y)),
    );
    counts(w, rows, big);
    for (const row of rows) w.push(row);
  } else {
    const plane = new Float32Array(width * height);
    for (let p = 0; p < plane.length; p++) plane[p] = s.data[p * 4 + c];
    w.push(await zipPredicted(plane, width, height, s.depth as 16 | 32, pack));
  }
  return w;
}

/**
 * One channel's plane (`width` × `height` samples: 0–1 at 16 bits, floats
 * as they are at 32) as Photoshop packs a deep layer channel, ZIP with
 * prediction: at 16 bits each sample the step from the one before it in
 * the row, at 32 each row's bytes as planes (most significant first),
 * then steps. `pack` deflates (the platform's by default).
 */
export async function zipPredicted(
  plane: Float32Array,
  width: number,
  height: number,
  depth: 16 | 32,
  pack: Deflate = deflate,
): Promise<Uint8Array> {
  if (depth === 16) {
    const predicted = new Uint8Array(width * height * 2);
    for (let y = 0; y < height; y++) {
      let before = 0;
      for (let x = 0; x < width; x++) {
        const at = y * width + x;
        const v = sample16(plane[at]);
        const step = (v - before) & 65535;
        before = v;
        predicted[at * 2] = step >> 8;
        predicted[at * 2 + 1] = step & 255;
      }
    }
    return pack(predicted);
  }
  const predicted = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    predictFloatRow(
      plane.subarray(y * width, (y + 1) * width),
      predicted.subarray(y * width * 4),
      1,
    );
  }
  return pack(predicted);
}

/** A Pascal string of Latin-1 (others as '?'), padded to a multiple of `multiple` with its length byte. */
function pascal(w: Writer, name: string, multiple: number) {
  const latin = [...name]
    .map((c) => c.charCodeAt(0))
    .map((c) => (c < 256 ? c : 63))
    .slice(0, 255);
  const bytes = new Uint8Array(
    Math.ceil((latin.length + 1) / multiple) * multiple,
  );
  bytes[0] = latin.length;
  bytes.set(latin, 1);
  w.push(bytes);
}

/** The layer records and their channels' data: the layer info, without its length. */
async function layerInfo(
  layers: readonly PsdLayerToWrite[],
  depth: 8 | 16 | 32,
  transfer: FloatTransfer,
  method: Method,
  big: boolean,
  transparency: boolean,
  pack: Deflate,
): Promise<Writer> {
  const records = new Writer();
  const data = new Writer();
  for (const layer of layers) {
    const { picture, left, top } = layer;
    const s = samplesOf(picture, depth, transfer, false);
    // Transparency, then red, green, blue.
    const channels = await Promise.all(
      [3, 0, 1, 2].map((c) => layerChannel(s, c, method, big, pack)),
    );
    records.i32(top);
    records.i32(left);
    records.i32(top + picture.height);
    records.i32(left + picture.width);
    records.u16(4);
    [-1, 0, 1, 2].forEach((id, k) => {
      records.i16(id);
      records.size(channels[k].length, big);
    });
    const blend = layer.blend ?? 'norm';
    if (!/^[\x20-\x7e]{4}$/.test(blend)) {
      throw new Error(`“${blend}” is not a Photoshop blend mode key.`);
    }
    records.text('8BIM');
    records.text(blend);
    records.u8(Math.round(Math.min(1, Math.max(0, layer.opacity ?? 1)) * 255));
    records.u8(layer.clipping ? 1 : 0);
    // Bit 3: bit 4 means something (Photoshop 5 on); bit 1: hidden.
    records.u8(0x08 | (layer.hidden ? 0x02 : 0));
    records.u8(0);
    const extra = new Writer();
    extra.u32(0); // no layer mask
    extra.u32(0); // no blending ranges
    pascal(extra, layer.name, 4);
    if (layer.id !== undefined) {
      extra.text('8BIMlyid');
      extra.u32(4);
      extra.u32(layer.id);
    }
    // The name in full: "luni", its length in UTF-16 units, then those.
    const unicode = new Writer();
    unicode.u32(layer.name.length);
    for (let i = 0; i < layer.name.length; i++) {
      unicode.u16(layer.name.charCodeAt(i));
    }
    unicode.pad(4);
    extra.text('8BIMluni');
    extra.u32(unicode.length);
    extra.append(unicode);
    records.u32(extra.length);
    records.append(extra);
    for (const channel of channels) data.append(channel);
  }
  const info = new Writer();
  info.i16(transparency ? -layers.length : layers.length);
  info.append(records);
  info.append(data);
  info.pad(4);
  return info;
}

/** The file's own image: every channel, RLE (counts first) or raw. */
function ownImage(s: Samples, channels: number, rle: boolean, big: boolean) {
  const w = new Writer();
  w.u16(rle ? 1 : 0);
  if (!rle) {
    for (let c = 0; c < channels; c++) {
      for (let y = 0; y < s.height; y++) w.push(rowOf(s, c, y));
    }
    return w;
  }
  const rows: Uint8Array[] = [];
  for (let c = 0; c < channels; c++) {
    for (let y = 0; y < s.height; y++)
      rows.push(packBitsEncode(rowOf(s, c, y)));
  }
  counts(w, rows, big);
  for (const row of rows) w.push(row);
  return w;
}

/** An image resource block: 8BIM, its id, no name, its data padded to even. */
function resource(w: Writer, id: number, data: Uint8Array) {
  w.text('8BIM');
  w.u16(id);
  w.u16(0);
  w.u32(data.length);
  w.push(data);
  w.pad(2);
}

/**
 * A Photoshop file (PSD, or PSB when big) of `picture`, the document drawn
 * together, at `depth` bits a channel, with `layers` as its pixel layers.
 */
export async function encodePsd(
  picture: FloatPicture,
  options: PsdOptions,
): Promise<Uint8Array> {
  const { width, height } = picture;
  const { depth, compression = 'compressed', dpi = 72 } = options;
  const side = Math.max(width, height);
  const big = options.big ?? side > PSD_SIDE;
  if (side > (big ? PSB_SIDE : PSD_SIDE)) {
    throw new Error(
      big
        ? `A Photoshop file is at most ${PSB_SIDE} pixels a side.`
        : `Past ${PSD_SIDE} pixels a side, a Photoshop file must be a PSB.`,
    );
  }
  const transfer = depth === 32 ? (options.transfer ?? 'linear') : 'as-given';
  const icc =
    options.icc ?? (transfer === 'linear' ? linearSrgbIcc() : undefined);
  const transparency = !isOpaque(picture);
  const layers =
    options.layers ??
    (transparency ? [{ name: 'Layer 0', picture, left: 0, top: 0 }] : []);
  const packed = compression === 'compressed';
  const method: Method = !packed ? 0 : depth === 8 ? 1 : 3;

  const file = new Writer();
  file.text('8BPS');
  file.u16(big ? 2 : 1);
  file.push(new Uint8Array(6));
  const channels = transparency ? 4 : 3;
  file.u16(channels);
  file.u32(height);
  file.u32(width);
  file.u16(depth);
  file.u16(3); // RGB
  file.u32(0); // no color mode data

  const resources = new Writer();
  // 1005, resolution: pixels an inch (16.16) across and down, shown in inches.
  const resolution = new Uint8Array(16);
  const view = new DataView(resolution.buffer);
  for (const at of [0, 8]) {
    view.setUint32(at, Math.round(dpi * 65536));
    view.setUint16(at + 4, 1);
    view.setUint16(at + 6, 1);
  }
  resource(resources, 1005, resolution);
  if (icc) resource(resources, 1039, icc);
  file.u32(resources.length);
  file.append(resources);

  const section = new Writer();
  if (layers.length) {
    const info = await layerInfo(
      layers,
      depth,
      transfer,
      method,
      big,
      transparency,
      options.pack ?? deflate,
    );
    if (depth === 8) {
      section.size(info.length, big);
      section.append(info);
      section.u32(0); // no global layer mask
    } else {
      // Deeper layers go in their own block after an empty layer info.
      section.size(0, big);
      section.u32(0);
      section.text(big ? '8B64' : '8BIM');
      section.text(depth === 16 ? 'Lr16' : 'Lr32');
      section.size(info.length, big);
      section.append(info);
    }
  }
  file.size(section.length, big);
  file.append(section);

  const own = samplesOf(picture, depth, transfer, transparency);
  file.append(ownImage(own, channels, packed && depth === 8, big));
  return file.bytes();
}
