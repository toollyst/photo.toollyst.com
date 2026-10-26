import { type Deflate, deflate } from './deflate';
import {
  type FloatPicture,
  linearOf,
  linearSrgbIcc,
  inflate as platformInflate,
  sample16,
} from './float-picture';
import { packBitsDecode } from './packbits';
import {
  eachImageRow,
  infoBlockAt,
  isInfoBlock,
  type Layout,
  LONG_BLOCKS,
  layoutOf,
  resourceBlocks,
} from './psd-channels';
import { zipPredicted } from './psd-file';
import { laidOut, PsdWriter } from './psd-writer';
import type { Inflate } from './tiff';

/*
 * A Photoshop file made 16 or 32 bits a channel deep from one written at
 * 8 (Photoshop's 16 and 32 Bits/Channel): everything the file says stays
 * as it was, byte for byte (groups, blend modes, effects, adjustment and
 * shape layers, smart objects, text, masks, blending ranges, image
 * resources, linked files), and only the samples change: each layer
 * record's channels, by its layer id ("lyid"), from the float picture
 * given for it, the file's own image from the composite given, its alpha
 * channels from the floats given; whatever is not given, its own 8-bit
 * samples as they are (v / 255), never rounded again. The file library
 * (ag-psd) writes everything a document says but only at 8 bits; this is
 * how the app's Photoshop file gets deeper without losing any of it.
 *
 * Kept as Photoshop keeps a deep file (as `encodePsd` writes one):
 * - The layers in the "Lr16"/"Lr32" block after the global layer mask
 *   info, the layer info itself empty; every layer channel ZIP with
 *   prediction (an empty one raw), the file's own image raw.
 * - 16 bits are 0–65535 (cut to 0–1); 32 bits are floats of linear
 *   light, colors only (transparency, masks and alpha channels as they
 *   are), with a linear sRGB profile unless one is given.
 * - The file's own image of a see-through document over white, as the
 *   8-bit one is.
 * - A PSB when the 8-bit file is one or past what a PSD holds (2 GB, the
 *   file or any length in it, its channels as encoded): a PSD's long
 *   additional info blocks then widened as a PSB holds them.
 * Pure but for the platform's (De)compression streams, unless `pack` and
 * `inflate` are given.
 */

/** A layer's pixels at full precision: straight RGBA in the working space, its top left on the canvas. */
export type DeepPsdLayer = { picture: FloatPicture; left: number; top: number };

export type DeepPsdOptions = {
  depth: 16 | 32;
  /** Each layer record's pixels, by its layer id; a record not here keeps its own. */
  layers?: ReadonlyMap<number, DeepPsdLayer>;
  /** The document drawn together, the file's size, straight alpha. */
  composite?: FloatPicture;
  /** The alpha channels (saved selections), the file's size, 0–1, in order. */
  alphas?: readonly Float32Array[];
  /** The ICC profile the samples are in: at 32 bits a linear one, linear sRGB when not given. */
  icc?: Uint8Array;
  /** A PSB even from a PSD; on its own when the 8-bit file is one or past 2 GB. */
  big?: boolean;
};

const ICC_PROFILE = 1039;

type Box = { top: number; left: number; bottom: number; right: number };

type Channel = { id: number; length: number };

type RecordPart = {
  box: Box;
  channels: Channel[];
  /** Where the blend mode signature is: from it to the end of the extra data kept as it is. */
  head: number;
  /** The extra data (after its length), its additional info blocks, and its end. */
  extra: [number, number, number];
  /** The user mask's box and the real user mask's, for channels −2 and −3. */
  mask: Box | null;
  realMask: Box | null;
  id: number | null;
};

const width = (b: Box) => Math.max(0, b.right - b.left);
const height = (b: Box) => Math.max(0, b.bottom - b.top);

/** The layer records at the layer info (at its count), and where their channels' data starts. */
function recordsOf(
  bytes: Uint8Array,
  start: number,
  big: boolean,
): { count: number; records: RecordPart[]; data: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const box = (at: number): Box => ({
    top: view.getInt32(at),
    left: view.getInt32(at + 4),
    bottom: view.getInt32(at + 8),
    right: view.getInt32(at + 12),
  });
  const count = view.getInt16(start);
  const records: RecordPart[] = [];
  let at = start + 2;
  for (let k = 0; k < Math.abs(count); k++) {
    const own = box(at);
    const channelCount = view.getUint16(at + 16);
    at += 18;
    const channels: Channel[] = [];
    for (let c = 0; c < channelCount; c++) {
      channels.push({
        id: view.getInt16(at),
        length: big
          ? Number(view.getBigUint64(at + 2))
          : view.getUint32(at + 2),
      });
      at += big ? 10 : 6;
    }
    const head = at;
    at += 12; // blend signature, key, opacity, clipping, flags, filler
    const extraEnd = at + 4 + view.getUint32(at);
    at += 4;
    const extra = at;
    const maskLength = view.getUint32(at);
    let mask: Box | null = null;
    let realMask: Box | null = null;
    if (maskLength >= 18) {
      mask = box(at + 4);
      if (maskLength >= 36) realMask = box(at + 24);
    }
    at += 4 + maskLength;
    at += 4 + view.getUint32(at); // blending ranges
    at += (bytes[at] + 4) & ~3; // the Pascal name, padded to 4
    const info = at;
    let id: number | null = null;
    while (at + 12 <= extraEnd && !isInfoBlock(view, at)) at++;
    while (at + 12 <= extraEnd && isInfoBlock(view, at)) {
      const block = infoBlockAt(bytes, at, big);
      if (block.key === 'lyid' && block.length >= 4) {
        id = view.getUint32(block.body);
      }
      at = block.next;
    }
    records.push({
      box: own,
      channels,
      head,
      extra: [extra, info, extraEnd],
      mask,
      realMask,
      id,
    });
    at = extraEnd;
  }
  return { count, records, data: at };
}

/**
 * The additional info blocks of a PSD from `from` to `to` as a PSB holds
 * them: the long ones (LONG_BLOCKS) signed 8B64, their length in 8 bytes;
 * the rest, and what lies between blocks (padding), as they were.
 */
function widened(bytes: Uint8Array, from: number, to: number): PsdWriter {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new PsdWriter();
  let at = from;
  while (at < to) {
    if (at + 12 > to || !isInfoBlock(view, at)) {
      let next = at + 1;
      while (next + 12 <= to && !isInfoBlock(view, next)) next++;
      if (next + 12 > to) next = to;
      out.push(bytes.subarray(at, next));
      at = next;
      continue;
    }
    const key = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const body = at + 12;
    const end = Math.min(to, body + view.getUint32(at + 8));
    if (LONG_BLOCKS.has(key)) {
      out.text('8B64');
      out.text(key);
      out.size(end - body, true);
    } else {
      out.push(bytes.subarray(at, body));
    }
    out.push(bytes.subarray(body, end));
    at = end;
  }
  return out;
}

/** An 8-bit channel's data (after its compression) as 0–1 values, `w` × `h`. */
async function eightBitPlane(
  body: Uint8Array,
  compression: number,
  w: number,
  h: number,
  big: boolean,
  inflate: Inflate,
): Promise<Float32Array> {
  const plane = new Float32Array(w * h);
  let raw: Uint8Array;
  if (compression === 1) {
    const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
    const countBytes = big ? 4 : 2;
    let at = h * countBytes;
    for (let y = 0; y < h; y++) {
      const length = big
        ? view.getUint32(y * countBytes)
        : view.getUint16(y * countBytes);
      const row = packBitsDecode(body.subarray(at, at + length), w);
      for (let x = 0; x < w; x++) plane[y * w + x] = row[x] / 255;
      at += length;
    }
    return plane;
  }
  if (compression === 0) raw = body;
  else if (compression === 2 || compression === 3) raw = await inflate(body);
  else throw new Error('This Photoshop file has a channel that can’t be read.');
  for (let y = 0; y < h; y++) {
    let before = 0;
    for (let x = 0; x < w; x++) {
      let v = raw[y * w + x];
      // ZIP with prediction: each byte the step from the one before.
      if (compression === 3) v = before = (v + before) & 255;
      plane[y * w + x] = v / 255;
    }
  }
  return plane;
}

/** Channel `c` (0–3: R, G, B, alpha) of `layer` laid in `box` as 0–1 values (transparent outside it). */
function planeOfLayer(layer: DeepPsdLayer, c: number, b: Box): Float32Array {
  const w = width(b);
  const h = height(b);
  const plane = new Float32Array(w * h);
  const { picture } = layer;
  for (let y = 0; y < h; y++) {
    const py = b.top + y - layer.top;
    if (py < 0 || py >= picture.height) continue;
    for (let x = 0; x < w; x++) {
      const px = b.left + x - layer.left;
      if (px < 0 || px >= picture.width) continue;
      plane[y * w + x] = picture.data[(py * picture.width + px) * 4 + c];
    }
  }
  return plane;
}

/** Colors as a 32-bit file holds them: linear light. */
const toLinear = (plane: Float32Array) => {
  for (let i = 0; i < plane.length; i++) plane[i] = linearOf(plane[i]);
  return plane;
};

/** A plane as one channel of a deep layer: its compression, then its data, as parts. */
async function deepChannel(
  plane: Float32Array,
  w: number,
  h: number,
  depth: 16 | 32,
  pack: Deflate,
): Promise<Uint8Array[]> {
  if (!w || !h) return [Uint8Array.of(0, 0)];
  return [Uint8Array.of(0, 3), await zipPredicted(plane, w, h, depth, pack)];
}

/** The layer records with their channels made deep: each channel's parts, in the record's order. */
type DeepRecords = {
  count: number;
  records: { record: RecordPart; made: Uint8Array[][] }[];
};

/** Every layer record's channels at `options.depth`, encoded (what does not hang on PSD or PSB). */
async function deepRecords(
  bytes: Uint8Array,
  layout: Layout,
  start: number,
  options: DeepPsdOptions,
  pack: Deflate,
  inflate: Inflate,
): Promise<DeepRecords> {
  const { big } = layout;
  const { depth } = options;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { count, records, data } = recordsOf(bytes, start, big);
  const deep: DeepRecords['records'] = [];
  let at = data;
  for (const record of records) {
    const given =
      record.id === null ? undefined : options.layers?.get(record.id);
    const made: Uint8Array[][] = [];
    for (const { id, length } of record.channels) {
      const body = bytes.subarray(at + 2, at + length);
      const compression = length >= 2 ? view.getUint16(at) : 0;
      at += length;
      const b =
        id === -2 ? record.mask : id === -3 ? record.realMask : record.box;
      const w = b ? width(b) : 0;
      const h = b ? height(b) : 0;
      const color = id >= 0 && id < 3;
      let plane: Float32Array;
      if (given && b && id >= -1 && id < 3) {
        plane = planeOfLayer(given, id === -1 ? 3 : id, b);
      } else {
        plane =
          w && h && length > 2
            ? await eightBitPlane(body, compression, w, h, big, inflate)
            : new Float32Array(w * h);
      }
      if (depth === 32 && color) toLinear(plane);
      made.push(await deepChannel(plane, w, h, depth, pack));
    }
    deep.push({ record, made });
  }
  return { count, records: deep };
}

/**
 * The deep layer info: the records with their channels' new lengths (8
 * bytes in a PSB), then the channels. `widen`: a PSD's records made a
 * PSB's (their long additional info blocks).
 */
function deepLayerInfo(
  bytes: Uint8Array,
  deep: DeepRecords,
  big: boolean,
  widen: boolean,
): PsdWriter {
  const recordBytes = new PsdWriter();
  const channelBytes = new PsdWriter();
  for (const { record, made } of deep.records) {
    const { box } = record;
    recordBytes.i32(box.top);
    recordBytes.i32(box.left);
    recordBytes.i32(box.bottom);
    recordBytes.i32(box.right);
    recordBytes.u16(record.channels.length);
    record.channels.forEach(({ id }, k) => {
      const length = made[k].reduce((sum, part) => sum + part.length, 0);
      recordBytes.i16(id);
      recordBytes.size(length, big);
      for (const part of made[k]) channelBytes.push(part);
    });
    const [extra, info, end] = record.extra;
    if (!widen) {
      recordBytes.push(bytes.subarray(record.head, end));
      continue;
    }
    // Blend mode to filler as they were; the extra data with its blocks widened.
    recordBytes.push(bytes.subarray(record.head, record.head + 12));
    const data = new PsdWriter();
    data.push(bytes.subarray(extra, info));
    data.append(widened(bytes, info, end));
    recordBytes.u32(data.length);
    recordBytes.append(data);
  }
  const out = new PsdWriter();
  out.i16(deep.count);
  out.append(recordBytes);
  out.append(channelBytes);
  out.pad(4);
  return out;
}

/**
 * The file's own image as planes, as the deep file holds them (colors
 * linear light at 32 bits, over white where see-through): from the
 * composite and alpha channels given, else its own 8-bit channels.
 */
function ownPlanes(
  bytes: Uint8Array,
  layout: Layout,
  options: DeepPsdOptions,
): Float32Array[] {
  const { width: w, height: h, channels } = layout;
  const { depth, composite } = options;
  const planes = Array.from(
    { length: channels },
    () => new Float32Array(w * h),
  );
  const read = eachImageRow(bytes, layout, (c, y, row) => {
    const plane = planes[c];
    for (let x = 0; x < w; x++) plane[y * w + x] = row[x] / 255;
  });
  if (!read) throw new Error('This Photoshop file’s picture can’t be read.');
  const alphaAt = layout.transparency ? 3 : -1;
  if (composite && (composite.width !== w || composite.height !== h)) {
    throw new Error('The picture is not the Photoshop file’s size.');
  }
  for (let p = 0; p < w * h; p++) {
    if (composite && alphaAt >= 0) {
      planes[alphaAt][p] = composite.data[p * 4 + 3];
    }
    const a = alphaAt >= 0 ? Math.min(1, Math.max(0, planes[alphaAt][p])) : 1;
    for (let c = 0; c < 3; c++) {
      let v = planes[c][p];
      if (composite) v = composite.data[p * 4 + c];
      // The 8-bit file's colors are over white already: taken off first.
      else if (a > 0 && a < 1) v = (v - 1 + a) / a;
      if (depth === 32) v = linearOf(v);
      // The own image of a see-through document: colors over white.
      planes[c][p] = a < 1 ? v * a + 1 - a : v;
    }
  }
  const first = 3 + (alphaAt >= 0 ? 1 : 0);
  for (const [k, alpha] of (options.alphas ?? []).entries()) {
    if (first + k >= channels) {
      throw new Error('There are more alpha channels than the file has.');
    }
    if (alpha.length !== w * h) {
      throw new Error('An alpha channel is not the Photoshop file’s size.');
    }
    planes[first + k].set(alpha);
  }
  return planes;
}

/** The own image, raw, at `depth`: its compression, then channel after channel, row by row (a part each). */
function rawImage(planes: Float32Array[], depth: 16 | 32): Uint8Array[] {
  const step = depth / 8;
  const parts = [Uint8Array.of(0, 0)];
  for (const plane of planes) {
    const out = new Uint8Array(plane.length * step);
    const view = new DataView(out.buffer);
    for (let i = 0, at = 0; i < plane.length; i++, at += step) {
      if (depth === 16) view.setUint16(at, sample16(plane[i]));
      else view.setFloat32(at, plane[i]);
    }
    parts.push(out);
  }
  return parts;
}

/**
 * The 8-bit Photoshop file `bytes` (PSD or PSB, RGB) at `options.depth`
 * bits a channel, all it says kept: see the top of this file. A Blob of
 * its parts, never one buffer. Throws for a file that is not 8-bit RGB.
 */
export async function deepenPsd(
  bytes: Uint8Array,
  options: DeepPsdOptions,
  pack: Deflate = deflate,
  inflate: Inflate = platformInflate,
): Promise<Blob> {
  return (await deepPsdParts(bytes, options, pack, inflate)).blob();
}

/** `deepenPsd`'s file as its parts, laid out. */
export async function deepPsdParts(
  bytes: Uint8Array,
  options: DeepPsdOptions,
  pack: Deflate = deflate,
  inflate: Inflate = platformInflate,
): Promise<PsdWriter> {
  const layout = layoutOf(bytes);
  if (!layout) throw new Error('This is not a Photoshop file.');
  if (layout.depth !== 8 || layout.mode !== 3) {
    throw new Error('Only an 8-bit RGB Photoshop file is made deeper.');
  }
  const { depth } = options;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // The header (its depth) and the color mode data, as they were.
  const head = bytes.slice(0, layout.resources[0] - 4);
  new DataView(head.buffer).setUint16(22, depth);

  // The image resources, the profile set when there is one to set.
  const icc = options.icc ?? (depth === 32 ? linearSrgbIcc() : undefined);
  const resources = new PsdWriter();
  const blocks = resourceBlocks(bytes, layout.resources);
  for (const [k, block] of blocks.entries()) {
    if (icc && block.id === ICC_PROFILE) continue;
    const end = blocks[k + 1]?.from ?? layout.resources[1];
    resources.push(bytes.subarray(block.from, end));
  }
  if (icc) {
    resources.text('8BIM');
    resources.u16(ICC_PROFILE);
    resources.u16(0);
    resources.u32(icc.length);
    resources.push(icc);
    resources.pad(2);
  }

  // The layers and masks section: the layer info empty, the global layer
  // mask info as it was, the layers in their deep block, then the blocks
  // the file had (linked files, patterns …) as they were.
  const size = layout.big ? 8 : 4;
  const sectionStart = layout.layers[0] + size;
  const sectionEnd = layout.image;
  const hasSection = sectionEnd > sectionStart;
  const infoLength = !hasSection
    ? 0
    : layout.big
      ? Number(view.getBigUint64(sectionStart))
      : view.getUint32(sectionStart);
  const maskAt = sectionStart + size + infoLength;
  const maskEnd = hasSection ? maskAt + 4 + view.getUint32(maskAt) : maskAt;
  // Every channel made deep first: their sizes say whether it is a PSB.
  const deep =
    infoLength > 0
      ? await deepRecords(
          bytes,
          layout,
          sectionStart + size,
          options,
          pack,
          inflate,
        )
      : null;
  const own = rawImage(ownPlanes(bytes, layout, options), depth);

  const write = (big: boolean) => {
    // A PSD made a PSB: its additional info blocks widened.
    const widen = big && !layout.big;
    const file = new PsdWriter();
    const top = head.slice();
    new DataView(top.buffer).setUint16(4, big ? 2 : 1);
    file.push(top);
    file.u32(resources.length);
    file.append(resources);
    const section = new PsdWriter();
    if (hasSection) {
      section.size(0, big);
      section.push(bytes.subarray(maskAt, maskEnd));
      if (deep) {
        const info = deepLayerInfo(bytes, deep, big, widen);
        section.text(big ? '8B64' : '8BIM');
        section.text(depth === 16 ? 'Lr16' : 'Lr32');
        section.size(info.length, big);
        section.append(info);
      }
      if (widen) section.append(widened(bytes, maskEnd, sectionEnd));
      else section.push(bytes.subarray(maskEnd, sectionEnd));
    }
    file.size(section.length, big);
    file.append(section);
    for (const part of own) file.push(part);
    return file;
  };
  // A PSB stays one.
  return laidOut(write, layout.big || options.big ? true : undefined);
}
