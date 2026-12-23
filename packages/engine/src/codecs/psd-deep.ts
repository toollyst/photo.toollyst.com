import { type FilePart, sizeOf } from './blob-parts';
import { type Deflater, platformDeflater } from './deflate';
import {
  type BandLimits,
  type FloatRows,
  placedRows,
  rowsOf,
} from './float-bands';
import {
  type FloatPicture,
  linearOf,
  linearSrgbIcc,
  inflate as platformInflate,
} from './float-picture';
import { packBitsDecode } from './packbits';
import {
  predictedPlane,
  rawChannels,
  rawPlaneOf,
  zippedChannels,
} from './psd-bands';
import {
  eachImageRow,
  infoBlockAt,
  isInfoBlock,
  type Layout,
  LONG_BLOCKS,
  layoutOf,
  resourceBlocks,
} from './psd-channels';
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
 * What is given is read a band of rows at a time and written as Blobs, so
 * no picture is whole in memory; the 8-bit file may then be a skeleton, a
 * 1 × 1 document with no pixels (`size` says the real one): everything a
 * file says, in a few KB, whatever the document's size.
 * Pure but for the platform's (De)compression streams, unless `deflater`
 * and `inflate` are given.
 */

/** A layer's pixels at full precision: straight RGBA in the working space, its top left on the canvas. */
export type DeepPsdLayer = {
  picture: FloatPicture | FloatRows;
  left: number;
  top: number;
};

export type DeepPsdOptions = {
  depth: 16 | 32;
  /** Each layer record's pixels, by its layer id; a record not here keeps its own. */
  layers?: ReadonlyMap<number, DeepPsdLayer>;
  /** The document drawn together, the file's size, straight alpha. */
  composite?: FloatPicture | FloatRows;
  /** The alpha channels (saved selections), the file's size, one float a pixel, 0–1, in order. */
  alphas?: readonly (Float32Array | FloatRows)[];
  /**
   * The document's size when the 8-bit file is a skeleton of another:
   * every layer with pixels, the composite and every alpha channel must
   * then be given.
   */
  size?: { width: number; height: number };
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
  deflater: Deflater,
): Promise<FilePart[]> {
  if (!w || !h) return [Uint8Array.of(0, 0)];
  return [
    Uint8Array.of(0, 3),
    await deflater.pack(predictedPlane(plane, 0, 1, w, h, depth)),
  ];
}

/** The layer records with their channels made deep: each channel's parts, in the record's order. */
type DeepRecords = {
  count: number;
  records: { record: RecordPart; made: FilePart[][] }[];
};

/** The color and transparency channels of a record: those a layer given holds. */
const isDrawn = ({ id }: Channel) => id >= -1 && id < 3;

/** A given layer's channels, by their ids, laid in the record's box (transparent outside it). */
async function givenChannels(
  layer: DeepPsdLayer,
  { box, channels }: RecordPart,
  depth: 16 | 32,
  deflater: Deflater,
  limits: BandLimits,
): Promise<Map<number, FilePart[]>> {
  const ids = channels.filter(isDrawn).map(({ id }) => id);
  const size = { width: width(box), height: height(box) };
  if (!size.width || !size.height) {
    return new Map(ids.map((id) => [id, [Uint8Array.of(0, 0)]]));
  }
  const source = placedRows(rowsOf(layer.picture), size, {
    x: layer.left - box.left,
    y: layer.top - box.top,
  });
  const zipped = await zippedChannels(
    source,
    ids.map((id) => (id === -1 ? 3 : id)),
    depth,
    depth === 32,
    deflater,
    limits,
  );
  return new Map(ids.map((id, k) => [id, [Uint8Array.of(0, 3), ...zipped[k]]]));
}

/** Every layer record's channels at `options.depth`, encoded (what does not hang on PSD or PSB). */
async function deepRecords(
  bytes: Uint8Array,
  layout: Layout,
  start: number,
  options: DeepPsdOptions,
  deflater: Deflater,
  inflate: Inflate,
  limits: BandLimits,
): Promise<DeepRecords> {
  const { big } = layout;
  const { depth } = options;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { count, records, data } = recordsOf(bytes, start, big);
  const deep: DeepRecords['records'] = [];
  let at = data;
  for (const record of records) {
    const layer =
      record.id === null ? undefined : options.layers?.get(record.id);
    const given = layer
      ? await givenChannels(layer, record, depth, deflater, limits)
      : null;
    const made: FilePart[][] = [];
    for (const { id, length } of record.channels) {
      const body = bytes.subarray(at + 2, at + length);
      const compression = length >= 2 ? view.getUint16(at) : 0;
      at += length;
      const own = given?.get(id);
      if (own) {
        made.push(own);
        continue;
      }
      const b =
        id === -2 ? record.mask : id === -3 ? record.realMask : record.box;
      const w = b ? width(b) : 0;
      const h = b ? height(b) : 0;
      const plane =
        w && h && length > 2
          ? await eightBitPlane(body, compression, w, h, big, inflate)
          : new Float32Array(w * h);
      if (depth === 32 && id >= 0 && id < 3) toLinear(plane);
      made.push(await deepChannel(plane, w, h, depth, deflater));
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
      const length = made[k].reduce((sum, part) => sum + sizeOf(part), 0);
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

/** The file's own 8-bit image, a plane of 0–1 values a channel. */
function eightBitImage(bytes: Uint8Array, layout: Layout): Float32Array[] {
  const { width: w, height: h, channels } = layout;
  const planes = Array.from(
    { length: channels },
    () => new Float32Array(w * h),
  );
  const read = eachImageRow(bytes, layout, (c, y, row) => {
    const plane = planes[c];
    for (let x = 0; x < w; x++) plane[y * w + x] = row[x] / 255;
  });
  if (!read) throw new Error('This Photoshop file’s picture can’t be read.');
  return planes;
}

/** One float a pixel in memory, given by rows. */
const planeRows = (
  plane: Float32Array,
  { width, height }: { width: number; height: number },
): FloatRows => ({
  width,
  height,
  rows: (top, rows) => plane.slice(top * width, (top + rows) * width),
});

/**
 * The file's own image as the deep file holds it, raw: its compression,
 * then channel after channel (colors linear light at 32 bits, over white
 * where see-through), from the composite and alpha channels given, else
 * its own 8-bit channels.
 */
async function ownImage(
  bytes: Uint8Array,
  layout: Layout,
  size: { width: number; height: number },
  options: DeepPsdOptions,
  limits: BandLimits,
): Promise<FilePart[]> {
  const { width: w, height: h } = size;
  const { depth, alphas = [] } = options;
  const composite = options.composite && rowsOf(options.composite);
  if (composite && (composite.width !== w || composite.height !== h)) {
    throw new Error('The picture is not the Photoshop file’s size.');
  }
  const seeThrough = layout.transparency;
  const drawn = seeThrough ? 4 : 3;
  const extra = layout.channels - drawn;
  if (alphas.length > extra) {
    throw new Error('There are more alpha channels than the file has.');
  }
  const given = alphas.map((alpha): FloatRows => {
    const fits =
      'rows' in alpha
        ? alpha.width === w && alpha.height === h
        : alpha.length === w * h;
    if (!fits) {
      throw new Error('An alpha channel is not the Photoshop file’s size.');
    }
    return 'rows' in alpha ? alpha : planeRows(alpha, size);
  });
  let kept: Float32Array[] | null = null;
  if (!composite || alphas.length < extra) {
    if (options.size) {
      throw new Error('A skeleton’s picture and alpha channels must be given.');
    }
    kept = eightBitImage(bytes, layout);
  }
  const own = kept;
  const source: FloatRows =
    composite ??
    ({
      ...size,
      rows(top, rows) {
        const out = new Float32Array(w * rows * 4);
        for (let c = 0; own && c < drawn; c++) {
          for (let p = 0; p < w * rows; p++)
            out[p * 4 + c] = own[c][top * w + p];
        }
        return out;
      },
    } satisfies FloatRows);
  const parts = await rawChannels(source, drawn, depth, limits, (floats) => {
    for (let p = 0; p < floats.length; p += 4) {
      const a = seeThrough ? Math.min(1, Math.max(0, floats[p + 3])) : 1;
      for (let c = 0; c < 3; c++) {
        let v = floats[p + c];
        // The 8-bit file's colors are over white already: taken off first.
        if (!composite && a > 0 && a < 1) v = (v - 1 + a) / a;
        if (depth === 32) v = linearOf(v);
        // The own image of a see-through document: colors over white.
        floats[p + c] = a < 1 ? v * a + 1 - a : v;
      }
    }
  });
  for (let k = 0; k < extra; k++) {
    const plane = given[k] ?? (own && planeRows(own[drawn + k], size));
    if (plane) parts.push(...(await rawPlaneOf(plane, depth, limits)));
  }
  return [Uint8Array.of(0, 0), ...parts];
}

/**
 * The 8-bit Photoshop file `bytes` (PSD or PSB, RGB) at `options.depth`
 * bits a channel, all it says kept: see the top of this file. A Blob of
 * its parts, never one buffer. Throws for a file that is not 8-bit RGB.
 */
export async function deepenPsd(
  bytes: Uint8Array,
  options: DeepPsdOptions,
  deflater: Deflater = platformDeflater,
  inflate: Inflate = platformInflate,
  limits: BandLimits = {},
): Promise<Blob> {
  return (await deepPsdParts(bytes, options, deflater, inflate, limits)).blob();
}

/** `deepenPsd`'s file as its parts, laid out. */
export async function deepPsdParts(
  bytes: Uint8Array,
  options: DeepPsdOptions,
  deflater: Deflater = platformDeflater,
  inflate: Inflate = platformInflate,
  limits: BandLimits = {},
): Promise<PsdWriter> {
  const layout = layoutOf(bytes);
  if (!layout) throw new Error('This is not a Photoshop file.');
  if (layout.depth !== 8 || layout.mode !== 3) {
    throw new Error('Only an 8-bit RGB Photoshop file is made deeper.');
  }
  const { depth } = options;
  const documentSize = options.size ?? layout;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // The header (its size and depth) and the color mode data, as they were.
  const head = bytes.slice(0, layout.resources[0] - 4);
  const headView = new DataView(head.buffer);
  headView.setUint32(14, documentSize.height);
  headView.setUint32(18, documentSize.width);
  headView.setUint16(22, depth);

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
          deflater,
          inflate,
          limits,
        )
      : null;
  const own = await ownImage(bytes, layout, documentSize, options, limits);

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
