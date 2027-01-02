import { toWorkingSpace } from '../color/working-space';
import {
  bytesOfFloats,
  type FloatPicture,
  inflate as platformInflate,
  undoFloatPredictor,
} from './float-picture';
import { packBitsDecode } from './packbits';
import {
  eachImageRow,
  infoBlockAt,
  isInfoBlock,
  type Layout,
  layoutOf,
} from './psd-channels';
import {
  colorsOf,
  type ModeColors,
  modeColorsOf,
  psdPicture,
} from './psd-colors';
import type { Inflate } from './tiff';

/*
 * A Photoshop file's pixels at full precision, for the 32-bit engine: the
 * composite picture (Maximize Compatibility) and each layer's channels, 1,
 * 8, 16 or 32 bits, in any color mode (`psd-colors.ts`), raw, PackBits, ZIP or ZIP with
 * prediction, its ICC profile kept; 32 bits are linear light, as
 * Photoshop keeps them. The rest of the file (blending, effects, text) is
 * the file library's (`readPsd`); the layers here come in the file's
 * order, so they pair with its. Pure: bytes in, floats out.
 */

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
  if (!colorsOf(layout) || layout.channels < colorsOf(layout)) {
    throw new Error('This Photoshop file’s color mode can’t be read.');
  }
  if (![1, 8, 16, 32].includes(layout.depth)) {
    throw new Error(`A ${layout.depth}-bit Photoshop file can’t be read yet.`);
  }
};

function layoutOrFail(bytes: Uint8Array): Layout {
  const layout = layoutOf(bytes);
  if (!layout) throw new Error('This is not a Photoshop file.');
  failMode(layout);
  return layout;
}

/** The ICC profile a Photoshop file embeds, its bytes as they were; undefined when none. */
export function readPsdProfile(bytes: Uint8Array): Uint8Array | undefined {
  const layout = layoutOf(bytes);
  return layout ? modeColorsOf(bytes, layout).profile : undefined;
}

/** A row of big-endian samples as 0–1 values (32 bits: the floats themselves), into `out` from `at`. A single bit is ink: 0 white. */
function readRow(
  row: Uint8Array,
  depth: number,
  out: Float32Array,
  at: number,
  count: number,
) {
  if (depth === 1) {
    for (let x = 0; x < count; x++) {
      out[at + x] = (row[x >> 3] >> (7 - (x & 7))) & 1 ? 0 : 1;
    }
    return;
  }
  const view = new DataView(row.buffer, row.byteOffset, row.byteLength);
  for (let x = 0; x < count; x++, at++) {
    out[at] =
      depth === 8
        ? row[x] / 255
        : depth === 16
          ? view.getUint16(x * 2) / 65535
          : view.getFloat32(x * 4);
  }
}

/** What white is in a mode's samples: paper, the lightest of Lab (its a and b in the middle). */
const whiteOf = ({ mode }: Layout) => (mode === 9 ? [1, 0.5, 0.5] : [1]);

/** The file's own picture as it is kept, a plane a channel: bytes at 8 bits, else 0–1 (32 bits: the floats themselves). */
function storedPlanes(
  bytes: Uint8Array,
  layout: Layout,
): (Uint8Array | Float32Array)[] {
  const { width, height, depth, channels } = layout;
  const planes = Array.from({ length: channels }, () =>
    depth === 8
      ? new Uint8Array(width * height)
      : new Float32Array(width * height),
  );
  const read = eachImageRow(bytes, layout, (c, y, row) => {
    const plane = planes[c];
    if (plane instanceof Uint8Array) plane.set(row, y * width);
    else readRow(row, depth, plane, y * width, width);
  });
  if (!read) throw new Error('This Photoshop file’s picture can’t be read.');
  return planes;
}

/** Rows `top` to `top + height` of the file's own picture, from its planes. */
function rowsOf(
  stored: readonly (Uint8Array | Float32Array)[],
  layout: Layout,
  of: ModeColors,
  top: number,
  height: number,
): FloatPicture {
  const { width } = layout;
  const colors = colorsOf(layout);
  const planes = stored.map((plane) => {
    const rows = plane.subarray(top * width, (top + height) * width);
    if (!(rows instanceof Uint8Array)) return rows.slice();
    const plane01 = new Float32Array(rows.length);
    for (let p = 0; p < rows.length; p++) plane01[p] = rows[p] / 255;
    return plane01;
  });
  const extra = planes.slice(colors);
  // The transparency, if kept, is the first extra channel.
  const alpha = (layout.transparency && extra.shift()) || null;
  if (alpha) {
    // Photoshop keeps the colors of a see-through composite over white.
    const white = whiteOf(layout);
    for (let c = 0; c < colors; c++) {
      const plane = planes[c];
      const under = white[c] ?? white[0];
      for (let p = 0; p < plane.length; p++) {
        const a = alpha[p];
        if (a > 0 && a < 1) plane[p] = (plane[p] - under * (1 - a)) / a;
      }
    }
  }
  return psdPicture(
    planes.slice(0, colors),
    alpha,
    { width, height },
    layout,
    of,
    extra,
  );
}

/**
 * The file's composite picture at full precision, in any color mode, its
 * transparency when the file keeps one (its colors taken off the white
 * Photoshop puts under them), its profile. Throws for what it can't read
 * (a compression Photoshop doesn't write there, a file cut short).
 */
export function readPsdComposite(bytes: Uint8Array): FloatPicture {
  const layout = layoutOrFail(bytes);
  const stored = storedPlanes(bytes, layout);
  return rowsOf(stored, layout, modeColorsOf(bytes, layout), 0, layout.height);
}

/** Pixels made floats at a time: enough that a profile's tables are made a few times at most, few enough for a large file. */
const BAND_PIXELS = 2 ** 22;

/** `readPsdComposite` in the working space as bytes, a band at a time: a large document's floats all at once don't fit. */
export function readPsdBytes(bytes: Uint8Array) {
  const layout = layoutOrFail(bytes);
  const { width, height } = layout;
  const stored = storedPlanes(bytes, layout);
  const of = modeColorsOf(bytes, layout);
  const data = new Uint8ClampedArray(width * height * 4);
  const rows = Math.max(1, Math.floor(BAND_PIXELS / width));
  for (let top = 0; top < height; top += rows) {
    const band = rowsOf(stored, layout, of, top, Math.min(rows, height - top));
    data.set(bytesOfFloats(toWorkingSpace(band).data), top * width * 4);
  }
  return { width, height, data, bits: layout.depth };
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
    while (at + 12 <= extraEnd && !isInfoBlock(view, at)) at++;
    while (at + 12 <= extraEnd && isInfoBlock(view, at)) {
      // In a PSB, a long block's length takes 8 bytes.
      const { key, body, length, next } = infoBlockAt(bytes, at, big);
      if (key === 'luni' && length >= 4) {
        const chars = view.getUint32(body);
        name = '';
        for (let i = 0; i < chars; i++) {
          name += String.fromCharCode(view.getUint16(body + 4 + i * 2));
        }
        name = name.replace(/\0+$/, '');
      }
      at = next;
    }
    at = extraEnd;
    records.push({ name, box: own, channels, mask, realMask });
  }
  return { records, data: at };
}

/** A channel's data (after its compression) as 0–1 values (32 bits: floats), `width` × `height`, into `out`. */
async function readChannel(
  data: Uint8Array,
  compression: number,
  width: number,
  height: number,
  depth: number,
  big: boolean,
  inflate: Inflate,
  out: Float32Array,
) {
  const bytesPer = depth / 8;
  const rowBytes = width * bytesPer;
  const into = (row: Uint8Array, y: number) =>
    readRow(row, depth, out, y * width, width);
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
 * by default). One at a time, so that a caller keeps only what it makes of
 * them.
 */
export async function* eachPsdLayer(
  bytes: Uint8Array,
  inflate: Inflate = platformInflate,
): AsyncGenerator<PsdLayerPixels> {
  const layout = layoutOrFail(bytes);
  if (!layout.layerInfo) return;
  const { depth, big } = layout;
  const colors = colorsOf(layout);
  // Spot inks are in the file's own picture only.
  const of = { ...modeColorsOf(bytes, layout), spots: [] };
  const { records, data } = recordsOf(bytes, layout.layerInfo, big);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = data;
  for (const record of records) {
    const { box } = record;
    const width = Math.max(0, box.right - box.left);
    const height = Math.max(0, box.bottom - box.top);
    const planes = new Map<number, Float32Array>();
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
        );
        masks.set(id, mask);
        continue;
      }
      if (!width || !height || id < -1 || id >= colors) continue;
      const plane = new Float32Array(width * height);
      await readChannel(
        body,
        compression,
        width,
        height,
        depth,
        big,
        inflate,
        plane,
      );
      planes.set(id, plane);
    }
    const inks = Array.from(
      { length: colors },
      (_, k) => planes.get(k) ?? new Float32Array(width * height).fill(1),
    );
    const picture =
      width && height
        ? psdPicture(
            inks,
            planes.get(-1) ?? null,
            { width, height },
            layout,
            of,
          )
        : null;
    yield {
      name: record.name,
      left: box.left,
      top: box.top,
      picture,
      mask: masks.get(-2) ?? null,
      realMask: masks.get(-3) ?? null,
    };
  }
}

/** `eachPsdLayer`'s, all at once. */
export async function readPsdLayers(
  bytes: Uint8Array,
  inflate?: Inflate,
): Promise<PsdLayerPixels[]> {
  const layers: PsdLayerPixels[] = [];
  for await (const layer of eachPsdLayer(bytes, inflate)) layers.push(layer);
  return layers;
}
