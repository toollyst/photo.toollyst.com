import { CMYK_DEFAULT, cmykToLab } from '../color/ink';
import { rgbOfHsb, rgbOfLab, toSrgb } from '../core/color/color-space';
import { packBitsDecode, packBitsEncode } from './packbits';

/*
 * The alpha channels of a Photoshop file (saved selections), which sit in
 * the file's own picture after its colors and which the file library
 * leaves out: read from the image data (raw or PackBits, 8, 16 or 32 bits),
 * with their names (image resources 1045, else 1006), and added to a file
 * that was written without them. A file whose layers count negative keeps
 * its picture's transparency in the first extra channel, which is no alpha
 * channel. Bytes only. Pure.
 */

/** One channel: 8 bits a pixel, the file's width × height, white selected. */
export type PsdChannel = {
  name: string;
  data: Uint8Array;
  /** An ink of its own (a spot channel), by the four inks (0–1) that stand for it: `data` is how much of it there is. */
  spot?: readonly number[];
};

/** A file's own picture, a channel a plane: its colors, transparency and alpha channels. */
export type PsdPlanes = {
  width: number;
  height: number;
  /** Photoshop's color mode: 1 grayscale, 3 RGB, 4 CMYK … */
  mode: number;
  color: Uint8Array[];
  transparency: Uint8Array | null;
  alphas: PsdChannel[];
};

/** Colors per mode: bitmap, gray, indexed, RGB, CMYK, duotone, Lab (a multichannel file's are its channels). */
export const COLORS: Record<number, number> = {
  0: 1,
  1: 1,
  2: 1,
  3: 3,
  4: 4,
  8: 1,
  9: 3,
};

const NAMES = 1006;
const UNICODE_NAMES = 1045;
/** How each channel is shown, its ink or its mask's color: as Photoshop keeps it, and as it did before. */
const DISPLAY = 1077;
const OLD_DISPLAY = 1007;

export type Layout = {
  big: boolean;
  channels: number;
  width: number;
  height: number;
  depth: number;
  mode: number;
  /** The image resources' blocks, after their length. */
  resources: [number, number];
  /** Where the layers and masks section starts (at its length) and ends. */
  layers: [number, number];
  /** Where the layer info starts (at its count of layers) and ends; null without layers. */
  layerInfo: [number, number] | null;
  /** The first extra channel is transparency: layers counted negative, or a block that says so (16 and 32 bits). */
  transparency: boolean;
  /** Where the image data starts (at its compression). */
  image: number;
};

/**
 * Blocks of additional info whose length takes 8 bytes in a large document
 * (PSB): the format's list, and "cinf", which the file library (ag-psd)
 * reads and writes so in a PSB.
 */
export const LONG_BLOCKS = new Set([
  'cinf',
  'LMsk',
  'Lr16',
  'Lr32',
  'Layr',
  'Mt16',
  'Mt32',
  'Mtrn',
  'Alph',
  'FMsk',
  'lnk2',
  'FEid',
  'FXid',
  'PxSD',
]);

/** Whether an additional info block starts at `at`: signed 8BIM or 8B64. */
export const isInfoBlock = (view: DataView, at: number) =>
  at + 4 <= view.byteLength &&
  (view.getUint32(at) === 0x3842494d || view.getUint32(at) === 0x38423634);

/**
 * The additional info block at `at` (at its signature): its key, its data,
 * and where the next may start (its data padded to even). Signed 8B64, or
 * in a large document (PSB) one of LONG_BLOCKS, its length takes 8 bytes.
 */
export function infoBlockAt(
  bytes: Uint8Array,
  at: number,
  big: boolean,
): { key: string; body: number; length: number; next: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const key = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
  const wide =
    view.getUint32(at) === 0x38423634 || (big && LONG_BLOCKS.has(key));
  const length = wide
    ? Number(view.getBigUint64(at + 8))
    : view.getUint32(at + 8);
  const body = at + (wide ? 16 : 12);
  return { key, body, length, next: body + length + (length & 1) };
}

/**
 * The layers and masks section (`start` at its length): where the layer
 * info is (its own part, or at 16 and 32 bits, whose own part is empty,
 * the Lr16 / Lr32 block of the additional info after the global mask), and
 * whether a block says that the file's own picture has transparency.
 */
function layerSectionOf(
  bytes: Uint8Array,
  start: number,
  end: number,
  big: boolean,
): { info: [number, number] | null; clear: boolean } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = big ? 8 : 4;
  let info: [number, number] | null = null;
  let clear = false;
  if (start + size > end) return { info, clear };
  const infoLength = big
    ? Number(view.getBigUint64(start))
    : view.getUint32(start);
  const data = start + size;
  if (infoLength > 0) info = [data, data + infoLength];
  let at = data + infoLength;
  if (at + 4 > end) return { info, clear };
  at += 4 + view.getUint32(at); // global layer mask info
  while (at + 12 <= end) {
    if (bytes[at] === 0) {
      at++; // padding some files leave between blocks
      continue;
    }
    if (!isInfoBlock(view, at)) break;
    const block = infoBlockAt(bytes, at, big);
    if (block.key === 'Lr16' || block.key === 'Lr32' || block.key === 'Layr') {
      info ??= [block.body, block.body + block.length];
    }
    clear ||= ['Mtrn', 'Mt16', 'Mt32'].includes(block.key);
    at = block.next;
  }
  return { info, clear };
}

export function layoutOf(bytes: Uint8Array): Layout | null {
  if (bytes.length < 34) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x38425053) return null; // 8BPS
  const version = view.getUint16(4);
  if (version !== 1 && version !== 2) return null;
  const big = version === 2;
  let at = 26;
  at += 4 + view.getUint32(at); // color mode data
  const resourcesLength = view.getUint32(at);
  const resources: [number, number] = [at + 4, at + 4 + resourcesLength];
  at = resources[1];
  const layersStart = at;
  const layersLength = big ? Number(view.getBigUint64(at)) : view.getUint32(at);
  const inside = at + (big ? 8 : 4);
  const image = inside + layersLength;
  if (image + 2 > bytes.length) return null;
  const { info: layerInfo, clear } = layerSectionOf(bytes, inside, image, big);
  const transparency =
    clear ||
    (!!layerInfo &&
      layerInfo[1] - layerInfo[0] >= 2 &&
      view.getInt16(layerInfo[0]) < 0);
  return {
    big,
    channels: view.getUint16(12),
    height: view.getUint32(14),
    width: view.getUint32(18),
    depth: view.getUint16(22),
    mode: view.getUint16(24),
    resources,
    layers: [layersStart, image],
    layerInfo,
    transparency,
    image,
  };
}

/** The image resources' blocks: id, and where its data is. */
export function resourceBlocks(
  bytes: Uint8Array,
  [start, end]: [number, number],
) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blocks: { id: number; from: number; data: [number, number] }[] = [];
  let at = start;
  while (at + 12 <= end) {
    const from = at;
    const id = view.getUint16(at + 4);
    const name = bytes[at + 6];
    at += 6 + ((name + 2) & ~1); // Pascal name, padded to even
    const size = view.getUint32(at);
    at += 4;
    blocks.push({ id, from, data: [at, at + size] });
    at += size + (size & 1);
  }
  return blocks;
}

function namesOf(bytes: Uint8Array, layout: Layout): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blocks = resourceBlocks(bytes, layout.resources);
  const unicode = blocks.find((block) => block.id === UNICODE_NAMES);
  if (unicode) {
    const names: string[] = [];
    let at = unicode.data[0];
    while (at + 4 <= unicode.data[1]) {
      const count = view.getUint32(at);
      at += 4;
      let name = '';
      for (let k = 0; k < count; k++, at += 2) {
        name += String.fromCharCode(view.getUint16(at));
      }
      names.push(name.replace(/\0+$/, ''));
    }
    return names;
  }
  const pascal = blocks.find((block) => block.id === NAMES);
  if (!pascal) return [];
  const names: string[] = [];
  let at = pascal.data[0];
  while (at < pascal.data[1]) {
    const length = bytes[at];
    names.push(
      new TextDecoder('latin1').decode(bytes.subarray(at + 1, at + 1 + length)),
    );
    at += 1 + length;
  }
  return names;
}

/**
 * Each row of each channel of the file's own picture, as stored (samples
 * big-endian, `depth` bits): raw or PackBits. False when it can't be read
 * (another compression, cut short).
 */
export function eachImageRow(
  bytes: Uint8Array,
  layout: Layout,
  visit: (channel: number, y: number, row: Uint8Array) => void,
): boolean {
  const { width, height, channels, depth, big } = layout;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rowBytes = Math.ceil((width * depth) / 8);
  const compression = view.getUint16(layout.image);
  let at = layout.image + 2;
  if (compression === 0) {
    if (at + channels * height * rowBytes > bytes.length) return false;
    for (let c = 0; c < channels; c++) {
      for (let y = 0; y < height; y++, at += rowBytes) {
        visit(c, y, bytes.subarray(at, at + rowBytes));
      }
    }
    return true;
  }
  if (compression !== 1) return false;
  const countBytes = big ? 4 : 2;
  const counts: number[] = [];
  for (let k = 0; k < channels * height; k++, at += countBytes) {
    if (at + countBytes > bytes.length) return false;
    counts.push(big ? view.getUint32(at) : view.getUint16(at));
  }
  let row = 0;
  for (let c = 0; c < channels; c++) {
    for (let y = 0; y < height; y++) {
      const length = counts[row++];
      if (at + length > bytes.length) return false;
      visit(c, y, packBitsDecode(bytes.subarray(at, at + length), rowBytes));
      at += length;
    }
  }
  return true;
}

/** A 0–1 value as the nearest level, past 0–1 (and NaN) held to the ends. */
const levelOf = (value: number) =>
  value > 0 ? Math.round(Math.min(1, value) * 255) : 0;

/**
 * Every channel of the file's own picture as 8-bit planes; null when it
 * can't be read. At 32 bits the samples are floats: the colors linear
 * light (Photoshop's 32 bits), sRGB encoded here as an 8-bit file's are;
 * transparency and alpha channels as they are.
 */
function planesOf(
  bytes: Uint8Array,
  layout: Layout,
  colors: number,
): Uint8Array[] | null {
  const { width, height, channels, depth } = layout;
  if (depth !== 8 && depth !== 16 && depth !== 32) return null;
  const step = depth / 8;
  const planes = Array.from(
    { length: channels },
    () => new Uint8Array(width * height),
  );
  const read = eachImageRow(bytes, layout, (c, y, row) => {
    const plane = planes[c];
    const at = y * width;
    if (depth === 32) {
      const view = new DataView(row.buffer, row.byteOffset, row.byteLength);
      for (let x = 0; x < width; x++) {
        const value = view.getFloat32(x * 4);
        plane[at + x] = levelOf(c < colors ? toSrgb(value) : value);
      }
      return;
    }
    // 16 bits: the high byte, big-endian first.
    for (let x = 0; x < width; x++) plane[at + x] = row[x * step];
  });
  return read ? planes : null;
}

/**
 * The file's own picture, a channel a plane, with its alpha channels named;
 * null when it is not a file this reads (1 bit, a mode without a known
 * count of colors, cut short).
 */
export function readPsdPlanes(bytes: Uint8Array): PsdPlanes | null {
  const layout = layoutOf(bytes);
  if (!layout) return null;
  const colors = COLORS[layout.mode];
  if (!colors || layout.channels < colors) return null;
  const planes = planesOf(bytes, layout, colors);
  if (!planes) return null;
  const extra = planes.slice(colors);
  const transparency =
    layout.transparency && extra.length ? (extra.shift() ?? null) : null;
  const names = lastOf(namesOf(bytes, layout), extra.length);
  return {
    width: layout.width,
    height: layout.height,
    mode: layout.mode,
    color: planes.slice(0, colors),
    transparency,
    alphas: extra.map((data, k) => ({
      name: names[k] || `Alpha ${k + 1}`,
      data,
    })),
  };
}

/** How many channels are left past the colors and the transparency. */
export const alphasOf = (layout: Layout, colors: number): number =>
  Math.max(0, layout.channels - colors - (layout.transparency ? 1 : 0));

/** The last `count` of a list: what says something of each extra channel has the transparency first where the file names it. */
export const lastOf = <T>(list: readonly T[], count: number): T[] =>
  list.slice(Math.max(0, list.length - count));

/** Bits a channel the file has (1, 8, 16 or 32), from its header; null when it isn't one. */
export function psdDepth(bytes: Uint8Array): number | null {
  return layoutOf(bytes)?.depth ?? null;
}

/** How many alpha channels a file says it has, without reading its pixels. */
export function psdAlphaCount(bytes: Uint8Array): number {
  const layout = layoutOf(bytes);
  const colors = layout && COLORS[layout.mode];
  if (!layout || !colors) return 0;
  return alphasOf(layout, colors);
}

/** An ink of its own a channel is printed with (a spot channel). */
export type Spot = {
  /** How it looks whole on paper: sRGB, 0–1. */
  solid: readonly number[];
};

/** How a color of the format's color spaces looks (its four numbers at `at`): sRGB, 0–1; null for one that isn't numbers (a book's). */
function shownColor(view: DataView, at: number): readonly number[] | null {
  const space = view.getUint16(at);
  const part = (k: number) => view.getUint16(at + 2 + k * 2) / 65535;
  const whole = (k: number) => view.getInt16(at + 2 + k * 2) / 100;
  let rgb: readonly number[] | null = null;
  if (space === 0) return [part(0), part(1), part(2)];
  if (space === 1) rgb = rgbOfHsb(part(0) * 360, part(1) * 100, part(2) * 100);
  else if (space === 2) {
    // Kept as the ink left out.
    const inks = [0, 1, 2, 3].map((k) => 1 - part(k));
    const [l, a, b] = cmykToLab(CMYK_DEFAULT, inks);
    rgb = rgbOfLab(l, a, b);
  } else if (space === 7) rgb = rgbOfLab(whole(0), whole(1), whole(2));
  else if (space === 8) return Array(3).fill(whole(0) / 100);
  return rgb?.map((v) => v / 255) ?? null;
}

/** The channels past the file's colors (a multichannel file's own) that are inks of their own; the others undefined. */
export function spotsOf(
  bytes: Uint8Array,
  layout: Layout,
): (Spot | undefined)[] {
  const blocks = resourceBlocks(bytes, layout.resources);
  const shown = blocks.find(({ id }) => id === DISPLAY);
  const old = blocks.find(({ id }) => id === OLD_DISPLAY);
  // A color space, four numbers, how solid and what it is: 13 bytes each,
  // after a version; as it was before, 14.
  const [from, step] = shown ? [4, 13] : [0, 14];
  const [start, end] = (shown ?? old)?.data ?? [0, 0];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const spots: (Spot | undefined)[] = [];
  for (let at = start + from; at + 13 <= end; at += step) {
    const solid = bytes[at + 12] === 2 ? shownColor(view, at) : null;
    spots.push(solid ? { solid } : undefined);
  }
  return spots;
}

const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];

/** An image resource block: 8BIM, its id, no name, its data padded to even. */
function resourceBlock(id: number, data: number[]): number[] {
  return [
    ...[0x38, 0x42, 0x49, 0x4d],
    ...u16(id),
    0,
    0,
    ...u32(data.length),
    ...data,
    ...(data.length & 1 ? [0] : []),
  ];
}

/** A channel as the Channels panel shows it: a spot's ink (kind 2), or a mask in red at half. Color space 2 is CMYK, its numbers the ink left out. */
const shownAs = (spot?: readonly number[]) =>
  spot
    ? [
        ...u16(2),
        ...spot.flatMap((v) => u16(Math.round((1 - v) * 65535))),
        ...u16(0),
        2,
      ]
    : [...u16(0), ...[65535, 0, 0, 0].flatMap(u16), ...u16(50), 0];

/**
 * What names the channels past the colors, and, with an ink of its own
 * among them, how each is shown (the resource Photoshop reads, and the
 * older one others do).
 */
export function channelResources(
  channels: readonly Pick<PsdChannel, 'name' | 'spot'>[],
): number[] {
  const shown = channels.map(({ spot }) => shownAs(spot));
  return [
    ...nameResources(channels.map(({ name }) => name)),
    ...(channels.some(({ spot }) => spot)
      ? [
          ...resourceBlock(
            OLD_DISPLAY,
            shown.flatMap((each) => [...each, 0]),
          ),
          ...resourceBlock(DISPLAY, [...u32(1), ...shown.flat()]),
        ]
      : []),
  ];
}

function nameResources(names: string[]): number[] {
  const pascal = names.flatMap((name) => {
    const latin = [...name]
      .map((c) => c.charCodeAt(0))
      .map((c) => (c < 256 ? c : 63))
      .slice(0, 255);
    return [latin.length, ...latin];
  });
  const unicode = names.flatMap((name) => {
    const chars = [...name, '\0'].map((c) => c.charCodeAt(0) & 0xffff);
    return [...u32(chars.length), ...chars.flatMap(u16)];
  });
  return [
    ...resourceBlock(NAMES, pascal),
    ...resourceBlock(UNICODE_NAMES, unicode),
  ];
}

/**
 * The file with `channels` added after the channels it has, named (the
 * names it had stay first). Throws when it is not a file this writes into:
 * 8 or 16 bits, raw or PackBits, each channel the file's size.
 */
export function withPsdChannels(
  bytes: Uint8Array,
  channels: readonly PsdChannel[],
): Uint8Array {
  if (!channels.length) return bytes;
  const layout = layoutOf(bytes);
  if (!layout) throw new Error('This is not a Photoshop file.');
  const { width, height, depth, big } = layout;
  if (depth !== 8 && depth !== 16) {
    throw new Error('Channels go only into 8- or 16-bit files.');
  }
  if (channels.some((channel) => channel.data.length !== width * height)) {
    throw new Error('A channel is not the file’s size.');
  }
  if (layout.channels + channels.length > 56) {
    throw new Error('A Photoshop file holds at most 56 channels.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const compression = view.getUint16(layout.image);
  const step = depth / 8;
  const rowOf = (channel: PsdChannel, y: number) => {
    const row = new Uint8Array(width * step);
    for (let x = 0; x < width; x++) {
      // 16 bits: the byte twice, so 255 is 65535.
      for (let b = 0; b < step; b++) {
        const value = channel.data[y * width + x];
        // A plate is black where there is ink.
        row[x * step + b] = channel.spot ? 255 - value : value;
      }
    }
    return row;
  };
  let image: Uint8Array;
  if (compression === 0) {
    const added = new Uint8Array(channels.length * height * width * step);
    let at = 0;
    for (const channel of channels) {
      for (let y = 0; y < height; y++, at += width * step) {
        added.set(rowOf(channel, y), at);
      }
    }
    image = concat([bytes.subarray(layout.image), added]);
  } else if (compression === 1) {
    const countBytes = big ? 4 : 2;
    const tableEnd = layout.image + 2 + layout.channels * height * countBytes;
    const rows = channels.flatMap((channel) =>
      Array.from({ length: height }, (_, y) =>
        packBitsEncode(rowOf(channel, y)),
      ),
    );
    if (rows.some((row) => row.length > (big ? 0xffffffff : 0xffff))) {
      throw new Error('A row is too long for this file.');
    }
    const table = rows.flatMap((row) =>
      big ? u32(row.length) : u16(row.length),
    );
    image = concat([
      bytes.subarray(layout.image, tableEnd),
      Uint8Array.from(table),
      bytes.subarray(tableEnd),
      ...rows,
    ]);
  } else {
    throw new Error('Channels go only into raw or PackBits files.');
  }

  // The names: those it had, then the new ones, in place of its own.
  const had = namesOf(bytes, layout);
  const alphas = psdAlphaCount(bytes);
  const named = [
    ...Array.from({ length: alphas }, (_, k) => ({
      name: had[k] || `Alpha ${k + 1}`,
    })),
    ...channels,
  ];
  const kept = resourceBlocks(bytes, layout.resources)
    .filter(
      ({ id }) => ![NAMES, UNICODE_NAMES, DISPLAY, OLD_DISPLAY].includes(id),
    )
    .map((block, k, all) =>
      bytes.subarray(block.from, all[k + 1]?.from ?? layout.resources[1]),
    );
  const resources = concat([...kept, Uint8Array.from(channelResources(named))]);

  const header = bytes.slice(0, layout.resources[0] - 4);
  header.set(u16(layout.channels + channels.length), 12);
  return concat([
    header,
    Uint8Array.from(u32(resources.length)),
    resources,
    bytes.subarray(layout.layers[0], layout.layers[1]),
    image,
  ]);
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
