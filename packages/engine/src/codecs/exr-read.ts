import type { ProfileSpec } from '../color/icc';
import { primariesOf, screen, type Xy } from '../color/profiles';
import { inflateAtMost } from './deflate';
import {
  EXR_LINES,
  EXR_UNREAD,
  type ExrBlockChannel,
  uncompressBlock,
} from './exr-blocks';
import { type FloatPicture, inflate as platformInflate } from './float-picture';
import type { Inflate } from './tiff';

/*
 * OpenEXR read at its own precision, for the 32-bit engine: scan lines or
 * tiles (the full-size level of a mipmapped one), half (16-bit) or float
 * (32-bit) channels, every compression but DWA (`exr-blocks.ts`), in any
 * line order. A file of several parts gives its first picture that has
 * colors, and says the rest didn't come in (`skipped`); deep parts are
 * passed over. The colors are R, G and B (A when there), or Y alone
 * (gray); a part of named layers ("beauty.R" …) gives the first layer that
 * has R, G and B. Light stays linear and unclamped (`linear`), alpha is
 * made straight again, and the `chromaticities` attribute, when there,
 * names the primaries (Rec. 709, sRGB's, when not). The data window is
 * the picture. Pure but for the inflate, which the caller gives (the file
 * workers in the render worker).
 */

const HALF = 1;
const FLOAT = 2;

/** Bytes a sample, by pixel type: UINT, HALF, FLOAT. */
const SIZES = [4, 2, 4];

/** Every half float's value, made the first time one is read. */
let halves: Float32Array | null = null;

function halfTable(): Float32Array {
  if (halves) return halves;
  halves = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const sign = h & 0x8000 ? -1 : 1;
    const exponent = (h >> 10) & 31;
    const mantissa = h & 1023;
    halves[h] =
      exponent === 0
        ? sign * mantissa * 2 ** -24
        : exponent === 31
          ? mantissa
            ? Number.NaN
            : sign * Number.POSITIVE_INFINITY
          : sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
  }
  return halves;
}

/** A channel as the file lists it (in a block, `ExrBlockChannel`). */
type Channel = ExrBlockChannel & { name: string };

type Header = {
  channels: Channel[];
  compression: number;
  box: [number, number, number, number];
  chromaticities?: number[];
  /** Tile size, when the part is tiled. */
  tiles?: { width: number; height: number };
  /** The part's type (multi-part files): scanlineimage, tiledimage, deepscanline, deeptile. */
  type?: string;
  /** Blocks in the part's offset table (multi-part files). */
  chunks?: number;
};

const SCAN_LINES = 'scanlineimage';
const TILES = 'tiledimage';

/** The header at `at` (its first attribute), read to its closing 0; where it ended. */
function readHeader(
  file: Uint8Array,
  view: DataView,
  from: number,
): { header: Header; end: number } {
  let at = from;
  const text = () => {
    const start = at;
    while (at < file.length && file[at]) at++;
    if (at >= file.length) throw new Error('This OpenEXR file is cut short.');
    return String.fromCharCode(...file.subarray(start, at++));
  };
  const header: Header = { channels: [], compression: -1, box: [0, 0, -1, -1] };
  let box = false;
  while (at < file.length && file[at]) {
    const name = text();
    const type = text();
    if (at + 4 > file.length)
      throw new Error('This OpenEXR file is cut short.');
    const size = view.getInt32(at, true);
    const start = at + 4;
    at = start + size;
    if (size < 0 || at > file.length) {
      throw new Error('This OpenEXR file is cut short.');
    }
    if (name === 'channels' && type === 'chlist') {
      let p = start;
      while (p < at && file[p]) {
        const begin = p;
        while (p < at && file[p]) p++;
        const channel = String.fromCharCode(...file.subarray(begin, p));
        p++;
        const pixelType = view.getInt32(p, true);
        const linear = file[p + 4] !== 0;
        const sampling = [
          view.getInt32(p + 8, true),
          view.getInt32(p + 12, true),
        ];
        p += 16;
        if (sampling[0] !== 1 || sampling[1] !== 1) {
          throw new Error(
            'This OpenEXR file keeps some colors at lower resolution, which can’t be read yet.',
          );
        }
        if (!(pixelType in SIZES)) {
          throw new Error(
            'This OpenEXR file’s channels are of an unknown type.',
          );
        }
        header.channels.push({
          name: channel,
          type: pixelType,
          size: SIZES[pixelType],
          linear,
        });
      }
    } else if (name === 'compression' && type === 'compression') {
      header.compression = file[start];
    } else if (name === 'dataWindow' && type === 'box2i') {
      header.box = [0, 4, 8, 12].map((k) =>
        view.getInt32(start + k, true),
      ) as Header['box'];
      box = true;
    } else if (name === 'chromaticities' && type === 'chromaticities') {
      header.chromaticities = Array.from({ length: 8 }, (_, k) =>
        view.getFloat32(start + k * 4, true),
      );
    } else if (name === 'tiles' && type === 'tiledesc') {
      header.tiles = {
        width: view.getUint32(start, true),
        height: view.getUint32(start + 4, true),
      };
    } else if (name === 'type' && type === 'string') {
      header.type = String.fromCharCode(...file.subarray(start, at));
    } else if (name === 'chunkCount' && type === 'int') {
      header.chunks = view.getInt32(start, true);
    }
  }
  if (!header.channels.length || !box || header.compression < 0) {
    throw new Error('This OpenEXR file lacks what a picture needs.');
  }
  return { header, end: at + 1 };
}

/** Says which compression a part has when it isn't one this reads. */
function checkCompression({ compression }: Header) {
  if (compression in EXR_LINES) return;
  const named = EXR_UNREAD[compression];
  throw new Error(
    named
      ? `An OpenEXR file compressed with ${named} can’t be read yet.`
      : 'This OpenEXR file’s compression is unknown.',
  );
}

/** The channels that are the picture's colors and alpha: R, G, B and A, or Y and A; null when it has none. */
function colorsOf(channels: Channel[]) {
  const layers = new Map<string, Map<string, Channel>>();
  for (const channel of channels) {
    const dot = channel.name.lastIndexOf('.');
    const layer = dot < 0 ? '' : channel.name.slice(0, dot);
    const own = layers.get(layer) ?? new Map<string, Channel>();
    own.set(channel.name.slice(dot + 1), channel);
    layers.set(layer, own);
  }
  const named = [...layers.keys()].sort();
  const rgb = named.find((layer) =>
    ['R', 'G', 'B'].every((c) => layers.get(layer)?.has(c)),
  );
  const gray = named.find((layer) => layers.get(layer)?.has('Y'));
  const layer = rgb ?? gray;
  const own = layer === undefined ? null : layers.get(layer);
  if (!own) return null;
  const picked = rgb !== undefined ? ['R', 'G', 'B'] : ['Y', 'Y', 'Y'];
  const colors = picked.map((c) => own.get(c) as Channel);
  const alpha = own.get('A') ?? null;
  return { colors, alpha, rgb: rgb !== undefined };
}

/** The space `chromaticities` name (red, green, blue and white xy), linear light; undefined for Rec. 709. */
function spaceOf(values: number[] | undefined): ProfileSpec | undefined {
  if (!values) return undefined;
  const [red, green, blue, white] = [0, 2, 4, 6].map(
    (k): Xy => [values[k], values[k + 1]],
  );
  const rec709: Xy[] = [
    [0.64, 0.33],
    [0.3, 0.6],
    [0.15, 0.06],
    [0.3127, 0.329],
  ];
  const same = [red, green, blue, white].every((p, i) =>
    p.every((v, k) => Math.abs(v - rec709[i][k]) <= 0.001),
  );
  if (same) return undefined;
  return screen(
    'OpenEXR chromaticities',
    primariesOf(red, green, blue, white),
    {
      kind: 'gamma',
      gamma: 1,
    },
  );
}

/** A part of the file: its header, and where its offset table starts. */
type Part = { header: Header; table: number; index: number };

/** What the file's parts say the skipped parts were, in plain words. */
const OTHER_PARTS = 'the file’s other parts (only its first picture came in)';

/**
 * The part read: the only one, or of several the first picture with R, G
 * and B (else Y); whether others were left out.
 */
function partOf(file: Uint8Array, view: DataView) {
  if (file.length < 8 || view.getUint32(0, true) !== 20000630) {
    throw new Error('Not an OpenEXR file.');
  }
  const flags = view.getUint32(4, true);
  if ((flags & 0xff) !== 2) {
    throw new Error('This OpenEXR file’s version can’t be read yet.');
  }
  const multi = (flags & 0x1000) !== 0;
  if (!multi) {
    if (flags & 0x800) {
      throw new Error('An OpenEXR file of deep data can’t be read yet.');
    }
    const { header, end } = readHeader(file, view, 8);
    // Version 2's tiled flag; a header of tiles says so too.
    if (flags & 0x200 && !header.tiles) {
      throw new Error('This OpenEXR file’s tiles aren’t described.');
    }
    if (!(flags & 0x200)) header.tiles = undefined;
    checkCompression(header);
    return { part: { header, table: end, index: -1 }, others: false };
  }
  const parts: Part[] = [];
  let at = 8;
  while (at < file.length && file[at]) {
    const { header, end } = readHeader(file, view, at);
    parts.push({ header, table: 0, index: parts.length });
    at = end;
  }
  at++;
  for (const part of parts) {
    const { chunks } = part.header;
    if (chunks === undefined || chunks < 0) {
      throw new Error('This OpenEXR file’s parts don’t say their blocks.');
    }
    part.table = at;
    at += chunks * 8;
  }
  const pictures = parts.filter(
    ({ header }) =>
      (header.type === SCAN_LINES || header.type === TILES) &&
      colorsOf(header.channels),
  );
  const part =
    pictures.find(({ header }) => colorsOf(header.channels)?.rgb) ??
    pictures[0];
  if (!part) {
    throw new Error(
      parts.some(({ header }) => header.type?.startsWith('deep'))
        ? 'An OpenEXR file of deep data can’t be read yet.'
        : 'This OpenEXR file has no colors this reads (R, G and B, or Y).',
    );
  }
  if (part.header.type !== TILES) part.header.tiles = undefined;
  else if (!part.header.tiles) {
    throw new Error('This OpenEXR file’s tiles aren’t described.');
  }
  checkCompression(part.header);
  return { part, others: parts.length > 1 };
}

/** One block of the picture: where it sits in the data window, its size, its bytes in the file. */
type Chunk = {
  x: number;
  y: number;
  width: number;
  lines: number;
  packed: Uint8Array;
};

/** An OpenEXR file's picture at its own precision: linear light, alpha straight. */
export async function decodeExr(
  file: Uint8Array,
  inflate: Inflate = (bytes, most) =>
    most === undefined ? platformInflate(bytes) : inflateAtMost(bytes, most),
): Promise<FloatPicture> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const { part, others } = partOf(file, view);
  const { header } = part;
  const { channels, compression, box, tiles } = header;
  const [xMin, yMin, xMax, yMax] = box;
  const width = xMax - xMin + 1;
  const height = yMax - yMin + 1;
  if (width <= 0 || height <= 0)
    throw new Error('The OpenEXR file has no picture.');
  const found = colorsOf(channels);
  if (!found) {
    throw new Error(
      'This OpenEXR file has no colors this reads (R, G and B, or Y).',
    );
  }
  const { colors, alpha } = found;
  for (const channel of [...colors, ...(alpha ? [alpha] : [])]) {
    if (channel.type !== HALF && channel.type !== FLOAT) {
      throw new Error(
        'This OpenEXR file’s colors are whole numbers, which can’t be read as colors.',
      );
    }
  }
  // The full-size level's blocks: the first in the table (a mipmap's
  // smaller levels come after).
  const across = tiles ? Math.ceil(width / tiles.width) : 1;
  const blocks = tiles
    ? across * Math.ceil(height / tiles.height)
    : Math.ceil(height / EXR_LINES[compression]);
  if (tiles && (tiles.width < 1 || tiles.height < 1)) {
    throw new Error('This OpenEXR file’s tiles aren’t described.');
  }
  if (part.table + blocks * 8 > file.length) {
    throw new Error('This OpenEXR file is cut short.');
  }
  const damaged = () => new Error('This OpenEXR file is damaged.');
  /** The block a table entry points at. */
  const chunkAt = (k: number): Chunk => {
    let offset = Number(view.getBigUint64(part.table + k * 8, true));
    if (part.index >= 0) {
      if (
        offset + 4 > file.length ||
        view.getInt32(offset, true) !== part.index
      )
        throw damaged();
      offset += 4;
    }
    if (tiles) {
      if (offset + 20 > file.length) throw damaged();
      const tx = view.getInt32(offset, true);
      const ty = view.getInt32(offset + 4, true);
      const levelX = view.getInt32(offset + 8, true);
      const levelY = view.getInt32(offset + 12, true);
      const size = view.getInt32(offset + 16, true);
      const x = tx * tiles.width;
      const y = ty * tiles.height;
      if (
        levelX !== 0 ||
        levelY !== 0 ||
        tx < 0 ||
        ty < 0 ||
        x >= width ||
        y >= height ||
        size < 0 ||
        offset + 20 + size > file.length
      ) {
        throw damaged();
      }
      return {
        x,
        y,
        width: Math.min(tiles.width, width - x),
        lines: Math.min(tiles.height, height - y),
        packed: file.subarray(offset + 20, offset + 20 + size),
      };
    }
    if (offset + 8 > file.length) throw damaged();
    const top = view.getInt32(offset, true) - yMin;
    const size = view.getInt32(offset + 4, true);
    if (top < 0 || top >= height || size < 0 || offset + 8 + size > file.length)
      throw damaged();
    return {
      x: 0,
      y: top,
      width,
      lines: Math.min(EXR_LINES[compression], height - top),
      packed: file.subarray(offset + 8, offset + 8 + size),
    };
  };
  const half = halfTable();
  const data = new Float32Array(width * height * 4);
  if (!alpha) for (let i = 3; i < data.length; i += 4) data[i] = 1;
  const unpack = async (k: number) => {
    const chunk = chunkAt(k);
    const block = { width: chunk.width, lines: chunk.lines, channels };
    const lineBytes = channels.reduce((n, c) => n + c.size * chunk.width, 0);
    const expected = chunk.lines * lineBytes;
    const raw = await uncompressBlock(
      compression,
      chunk.packed,
      block,
      expected,
      inflate,
    );
    if (raw.length !== expected)
      throw new Error('This OpenEXR file’s lines are cut short.');
    return { chunk, raw, lineBytes };
  };
  /** A block's samples into the picture. */
  const place = (chunk: Chunk, raw: Uint8Array, lineBytes: number) => {
    const samples = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    // The channels sit one after another in each line, in the file's order.
    const starts = new Map<Channel, number>();
    let start = 0;
    for (const channel of channels) {
      starts.set(channel, start);
      start += channel.size * chunk.width;
    }
    const picked: [Channel, number][] = colors.map((c, k) => [c, k]);
    if (alpha) picked.push([alpha, 3]);
    for (let line = 0; line < chunk.lines; line++) {
      const row = line * lineBytes;
      for (const [channel, offset] of picked) {
        const from = row + (starts.get(channel) ?? 0);
        let to = ((chunk.y + line) * width + chunk.x) * 4 + offset;
        for (let x = 0; x < chunk.width; x++, to += 4) {
          data[to] =
            channel.type === HALF
              ? half[samples.getUint16(from + x * 2, true)]
              : samples.getFloat32(from + x * 4, true);
        }
      }
    }
  };
  // Blocks inflate a few at a time, so the file workers stay busy.
  const AHEAD = 16;
  const pending = new Map<number, ReturnType<typeof unpack>>();
  let started = 0;
  for (let k = 0; k < blocks; k++) {
    while (started < blocks && started <= k + AHEAD) {
      const next = unpack(started);
      // Read in turn; one that fails early waits for its turn.
      next.catch(() => {});
      pending.set(started++, next);
    }
    const { chunk, raw, lineBytes } = await (pending.get(k) as ReturnType<
      typeof unpack
    >);
    pending.delete(k);
    place(chunk, raw, lineBytes);
  }
  if (alpha) {
    // OpenEXR's colors are premultiplied: straight again where it shows.
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a > 0 && a !== 1) {
        data[i] /= a;
        data[i + 1] /= a;
        data[i + 2] /= a;
      }
    }
  }
  const deep = [...colors, ...(alpha ? [alpha] : [])].some(
    (channel) => channel.type === FLOAT,
  );
  const picture: FloatPicture = {
    width,
    height,
    data,
    bits: deep ? 32 : 16,
    linear: true,
  };
  const space = spaceOf(header.chromaticities);
  if (space) picture.space = space;
  if (others) picture.skipped = [OTHER_PARTS];
  return picture;
}
