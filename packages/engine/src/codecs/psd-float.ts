import {
  type FloatPicture,
  inflate as platformInflate,
  undoFloatPredictor,
} from './float-picture';
import { packBitsDecode } from './packbits';
import {
  eachImageRow,
  type Layout,
  layoutOf,
  resourceBlocks,
} from './psd-channels';
import type { Inflate } from './tiff';

/*
 * A Photoshop file's pixels at full precision, for the 32-bit engine: the
 * composite picture (Maximize Compatibility) and each layer's channels,
 * 8, 16 or 32 bits, gray or RGB, raw, PackBits, ZIP or ZIP with
 * prediction, its ICC profile kept; 32 bits are linear light, as
 * Photoshop keeps them. The rest of the file (blending, effects, text) is
 * the file library's (`readPsd`); the layers here come in the file's
 * order, so they pair with its. Pure: bytes in, floats out.
 */

const ICC_PROFILE = 1039;

/** Colors a pixel per mode this reads: gray and RGB. */
const COLORS: Record<number, number> = { 1: 1, 3: 3 };

/** A layer's mask, in its own box on the canvas. */
export type PsdMaskPixels = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** 0 hidden – 1 shown, a value a pixel. */
  data: Float32Array;
  /** What it is outside its box (0 or 1). */
  outside: number;
};

/** One layer record's pixels, in the file's order (the bottom layer first, groups' records among them). */
export type PsdLayerPixels = {
  /** Its name, the Unicode one when it has it. */
  name: string;
  left: number;
  top: number;
  /** Its colors and transparency in its box; null when it has none (a group's record, an empty layer). */
  picture: FloatPicture | null;
  /** The user mask (channel −2). */
  mask: PsdMaskPixels | null;
  /** The real user mask (channel −3), when the layer has a vector mask too. */
  realMask: PsdMaskPixels | null;
};

const failMode = (layout: Layout) => {
  if (!COLORS[layout.mode]) {
    throw new Error(
      'This Photoshop file’s color mode can’t be read at full precision yet.',
    );
  }
  if (![8, 16, 32].includes(layout.depth)) {
    throw new Error(`A ${layout.depth}-bit Photoshop file can’t be read yet.`);
  }
};

function layoutOrFail(bytes: Uint8Array): Layout {
  const layout = layoutOf(bytes);
  if (!layout) throw new Error('This is not a Photoshop file.');
  failMode(layout);
  return layout;
}

function profileOf(bytes: Uint8Array, layout: Layout) {
  const block = resourceBlocks(bytes, layout.resources).find(
    (b) => b.id === ICC_PROFILE,
  );
  return block && bytes.slice(block.data[0], block.data[1]);
}

/** The ICC profile a Photoshop file embeds, its bytes as they were; undefined when none. */
export function readPsdProfile(bytes: Uint8Array): Uint8Array | undefined {
  const layout = layoutOf(bytes);
  return layout ? profileOf(bytes, layout) : undefined;
}

/** A row of big-endian samples as 0–1 values (32 bits: the floats themselves), into `out` from `at`, `step` apart. */
function readRow(
  row: Uint8Array,
  depth: number,
  out: Float32Array,
  at: number,
  step: number,
  count: number,
) {
  const view = new DataView(row.buffer, row.byteOffset, row.byteLength);
  for (let x = 0; x < count; x++, at += step) {
    out[at] =
      depth === 8
        ? row[x] / 255
        : depth === 16
          ? view.getUint16(x * 2) / 65535
          : view.getFloat32(x * 4);
  }
}

/** A new picture of the file's: opaque, its profile and linear light (32 bits) noted. */
function blank(
  width: number,
  height: number,
  layout: Layout,
  profile: Uint8Array | undefined,
): FloatPicture {
  const data = new Float32Array(width * height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 1;
  const picture: FloatPicture = { width, height, data, bits: layout.depth };
  if (profile) picture.profile = profile;
  if (layout.depth === 32) picture.linear = true;
  return picture;
}

/** Gray read into R: spread to G and B. */
function spreadGray(data: Float32Array) {
  for (let i = 0; i < data.length; i += 4) {
    data[i + 1] = data[i];
    data[i + 2] = data[i];
  }
}

/**
 * The file's composite picture at full precision: gray or RGB, its
 * transparency when the file keeps one (its colors taken off the white
 * Photoshop puts under them), its profile. Throws for what it
 * can't read (other color modes, 1-bit, a compression Photoshop doesn't
 * write there).
 */
export function readPsdComposite(bytes: Uint8Array): FloatPicture {
  const layout = layoutOrFail(bytes);
  const { width, height, depth, mode } = layout;
  const colors = COLORS[mode];
  const picture = blank(width, height, layout, profileOf(bytes, layout));
  const { data } = picture;
  // Colors into R (G, B); the transparency, if kept, the first extra channel.
  const alpha = layout.transparency ? colors : -1;
  const read = eachImageRow(bytes, layout, (c, y, row) => {
    const to = c < colors ? c : c === alpha ? 3 : -1;
    if (to >= 0) readRow(row, depth, data, y * width * 4 + to, 4, width);
  });
  if (!read) throw new Error('This Photoshop file’s picture can’t be read.');
  if (alpha >= 0) {
    // Photoshop keeps the colors of a see-through composite over white.
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a <= 0 || a >= 1) continue;
      for (let c = 0; c < colors; c++) data[i + c] = (data[i + c] - 1 + a) / a;
    }
  }
  if (colors === 1) spreadGray(data);
  return picture;
}

type Box = { top: number; left: number; bottom: number; right: number };

type LayerRecord = {
  name: string;
  box: Box;
  channels: { id: number; length: number }[];
  mask: (Box & { outside: number }) | null;
  realMask: (Box & { outside: number }) | null;
};

/** The layer records at `info` (at the count of layers), and where their channels' data starts. */
function recordsOf(
  bytes: Uint8Array,
  [start, end]: [number, number],
  big: boolean,
): { records: LayerRecord[]; data: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const box = (at: number): Box => ({
    top: view.getInt32(at),
    left: view.getInt32(at + 4),
    bottom: view.getInt32(at + 8),
    right: view.getInt32(at + 12),
  });
  const count = Math.abs(view.getInt16(start));
  const records: LayerRecord[] = [];
  let at = start + 2;
  for (let k = 0; k < count; k++) {
    if (at + 18 > end) throw new Error('This Photoshop file is cut short.');
    const own = box(at);
    const channelCount = view.getUint16(at + 16);
    at += 18;
    const channels: LayerRecord['channels'] = [];
    for (let c = 0; c < channelCount; c++) {
      const id = view.getInt16(at);
      const length = big
        ? Number(view.getBigUint64(at + 2))
        : view.getUint32(at + 2);
      channels.push({ id, length });
      at += big ? 10 : 6;
    }
    // Blend signature, key, opacity, clipping, flags, filler; then the extra data.
    at += 12;
    const extraEnd = at + 4 + view.getUint32(at);
    at += 4;
    // The mask data: a box, its color outside, flags; then the real mask's.
    const maskLength = view.getUint32(at);
    let mask: LayerRecord['mask'] = null;
    let realMask: LayerRecord['realMask'] = null;
    if (maskLength >= 18) {
      mask = { ...box(at + 4), outside: bytes[at + 20] / 255 };
      if (maskLength >= 36) {
        realMask = { ...box(at + 24), outside: bytes[at + 23] / 255 };
      }
    }
    at += 4 + maskLength;
    at += 4 + view.getUint32(at); // blending ranges
    let name = new TextDecoder('latin1').decode(
      bytes.subarray(at + 1, at + 1 + bytes[at]),
    );
    at += (bytes[at] + 4) & ~3; // a Pascal string padded to 4
    // Additional info: the Unicode name. Some files don't pad the name:
    // on to the next block's signature, as the file library does.
    const signed = (p: number) =>
      view.getUint32(p) === 0x3842494d || view.getUint32(p) === 0x38423634;
    while (at + 12 <= extraEnd && !signed(at)) at++;
    while (at + 12 <= extraEnd && signed(at)) {
      const key = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      const length = view.getUint32(at + 8);
      if (key === 'luni' && length >= 4) {
        const chars = view.getUint32(at + 12);
        name = '';
        for (let i = 0; i < chars; i++) {
          name += String.fromCharCode(view.getUint16(at + 16 + i * 2));
        }
        name = name.replace(/\0+$/, '');
      }
      at += 12 + length + (length & 1);
    }
    at = extraEnd;
    records.push({ name, box: own, channels, mask, realMask });
  }
  return { records, data: at };
}

/** A channel's data (after its compression) as 0–1 values (32 bits: floats), `width` × `height`, into `out` `step` apart. */
async function readChannel(
  data: Uint8Array,
  compression: number,
  width: number,
  height: number,
  depth: number,
  big: boolean,
  inflate: Inflate,
  out: Float32Array,
  offset: number,
  step: number,
) {
  const bytesPer = depth / 8;
  const rowBytes = width * bytesPer;
  const into = (row: Uint8Array, y: number) =>
    readRow(row, depth, out, offset + y * width * step, step, width);
  if (compression === 1) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const countBytes = big ? 4 : 2;
    let at = height * countBytes;
    for (let y = 0; y < height; y++) {
      const length = big
        ? view.getUint32(y * countBytes)
        : view.getUint16(y * countBytes);
      into(packBitsDecode(data.subarray(at, at + length), rowBytes), y);
      at += length;
    }
    return;
  }
  let raw = data;
  if (compression === 2 || compression === 3) raw = await inflate(data);
  else if (compression !== 0) {
    throw new Error(
      'This Photoshop file has a layer compressed in a way that can’t be read.',
    );
  }
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(rowBytes);
    row.set(raw.subarray(y * rowBytes, (y + 1) * rowBytes));
    if (compression === 3) {
      // ZIP with prediction: each value the step from the one before.
      if (depth === 32) undoFloatPredictor(row, 4, 1);
      else if (depth === 16) {
        const view = new DataView(row.buffer);
        for (let x = 1; x < width; x++) {
          view.setUint16(
            x * 2,
            (view.getUint16(x * 2) + view.getUint16(x * 2 - 2)) & 65535,
          );
        }
      } else {
        for (let x = 1; x < width; x++) row[x] = (row[x] + row[x - 1]) & 255;
      }
    }
    into(row, y);
  }
}

/**
 * Every layer record's pixels at full precision, in the file's order:
 * colors, transparency (−1), the user mask (−2) and the real user mask
 * (−3), each in its own box. ZIP is inflated by `inflate` (the platform's
 * by default).
 */
export async function readPsdLayers(
  bytes: Uint8Array,
  inflate: Inflate = platformInflate,
): Promise<PsdLayerPixels[]> {
  const layout = layoutOrFail(bytes);
  if (!layout.layerInfo) return [];
  const { depth, big } = layout;
  const colors = COLORS[layout.mode];
  const profile = profileOf(bytes, layout);
  const { records, data } = recordsOf(bytes, layout.layerInfo, big);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = data;
  const layers: PsdLayerPixels[] = [];
  for (const record of records) {
    const { box } = record;
    const width = Math.max(0, box.right - box.left);
    const height = Math.max(0, box.bottom - box.top);
    const picture =
      width && height ? blank(width, height, layout, profile) : null;
    const masks = new Map<number, PsdMaskPixels>();
    for (const { id, length } of record.channels) {
      const start = at;
      at += length;
      if (length < 2) continue;
      if (at > bytes.length)
        throw new Error('This Photoshop file is cut short.');
      const compression = view.getUint16(start);
      const body = bytes.subarray(start + 2, at);
      const maskBox =
        id === -2 ? record.mask : id === -3 ? record.realMask : null;
      if (maskBox) {
        const w = Math.max(0, maskBox.right - maskBox.left);
        const h = Math.max(0, maskBox.bottom - maskBox.top);
        if (!w || !h) continue;
        const mask: PsdMaskPixels = {
          left: maskBox.left,
          top: maskBox.top,
          width: w,
          height: h,
          data: new Float32Array(w * h),
          outside: maskBox.outside,
        };
        await readChannel(
          body,
          compression,
          w,
          h,
          depth,
          big,
          inflate,
          mask.data,
          0,
          1,
        );
        masks.set(id, mask);
        continue;
      }
      const to = id === -1 ? 3 : id >= 0 && id < colors ? id : -1;
      if (!picture || to < 0) continue;
      await readChannel(
        body,
        compression,
        width,
        height,
        depth,
        big,
        inflate,
        picture.data,
        to,
        4,
      );
    }
    if (picture && colors === 1) spreadGray(picture.data);
    layers.push({
      name: record.name,
      left: box.left,
      top: box.top,
      picture,
      mask: masks.get(-2) ?? null,
      realMask: masks.get(-3) ?? null,
    });
  }
  return layers;
}
