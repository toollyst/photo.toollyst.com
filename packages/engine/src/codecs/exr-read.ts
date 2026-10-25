import type { ProfileSpec } from '../color/icc';
import { primariesOf, screen, type Xy } from '../color/profiles';
import { inflateAtMost } from './deflate';
import { type FloatPicture, inflate as platformInflate } from './float-picture';
import type { Inflate } from './tiff';

/*
 * OpenEXR read at its own precision, for the 32-bit engine: one part of
 * scan lines, half (16-bit) or float (32-bit) channels, not compressed,
 * RLE, ZIPS (a line a block) or ZIP (16 lines), in any line order. The
 * colors are R, G and B (A when there), or Y alone (gray); a file of named
 * layers ("beauty.R" …) gives the first layer that has R, G and B. Light
 * stays linear and unclamped (`linear`), alpha is made straight again, and
 * the `chromaticities` attribute, when there, names the primaries (Rec. 709,
 * sRGB's, when not). The data window is the picture. Pure but for the
 * inflate, which the caller gives (the file workers in the render worker).
 */

/** Lines a block holds, by compression: none, RLE, ZIPS, ZIP. */
const LINES: Record<number, number> = { 0: 1, 1: 1, 2: 1, 3: 16 };

/** The other compressions, by name, to say which one a file has. */
const UNREAD: Record<number, string> = {
  4: 'PIZ',
  5: 'PXR24',
  6: 'B44',
  7: 'B44A',
  8: 'DWAA',
  9: 'DWAB',
};

const HALF = 1;
const FLOAT = 2;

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

/** A channel as the file lists it, and where its samples sit in a line. */
type Channel = { name: string; type: number; size: number; at: number };

type Header = {
  channels: Channel[];
  compression: number;
  box: [number, number, number, number];
  chromaticities?: number[];
  /** Header's end: the line offsets start here. */
  end: number;
};

function readHeader(file: Uint8Array, view: DataView): Header {
  if (file.length < 8 || view.getUint32(0, true) !== 20000630) {
    throw new Error('Not an OpenEXR file.');
  }
  const flags = view.getUint32(4, true);
  if ((flags & 0xff) !== 2) {
    throw new Error('This OpenEXR file’s version can’t be read yet.');
  }
  if (flags & 0x200) {
    throw new Error('A tiled OpenEXR file can’t be read yet.');
  }
  if (flags & 0x1800) {
    throw new Error(
      'An OpenEXR file of several parts or deep data can’t be read yet.',
    );
  }
  let at = 8;
  const text = () => {
    const start = at;
    while (at < file.length && file[at]) at++;
    if (at >= file.length) throw new Error('This OpenEXR file is cut short.');
    return String.fromCharCode(...file.subarray(start, at++));
  };
  let channels: Channel[] | null = null;
  let compression = -1;
  let box: Header['box'] | null = null;
  let chromaticities: number[] | undefined;
  while (at < file.length && file[at]) {
    const name = text();
    const type = text();
    const size = view.getInt32(at, true);
    const start = at + 4;
    at = start + size;
    if (size < 0 || at > file.length) {
      throw new Error('This OpenEXR file is cut short.');
    }
    if (name === 'channels' && type === 'chlist') {
      channels = [];
      let p = start;
      while (p < at && file[p]) {
        const from = p;
        while (p < at && file[p]) p++;
        const channel = String.fromCharCode(...file.subarray(from, p));
        p++;
        const pixelType = view.getInt32(p, true);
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
        channels.push({
          name: channel,
          type: pixelType,
          size: pixelType === HALF ? 2 : 4,
          at: 0,
        });
      }
    } else if (name === 'compression' && type === 'compression') {
      compression = file[start];
    } else if (name === 'dataWindow' && type === 'box2i') {
      box = [0, 4, 8, 12].map((k) =>
        view.getInt32(start + k, true),
      ) as Header['box'];
    } else if (name === 'chromaticities' && type === 'chromaticities') {
      chromaticities = Array.from({ length: 8 }, (_, k) =>
        view.getFloat32(start + k * 4, true),
      );
    }
  }
  if (!channels?.length || !box || compression < 0) {
    throw new Error('This OpenEXR file lacks what a picture needs.');
  }
  if (!(compression in LINES)) {
    const named = UNREAD[compression];
    throw new Error(
      named
        ? `An OpenEXR file compressed with ${named} can’t be read yet.`
        : 'This OpenEXR file’s compression is unknown.',
    );
  }
  return { channels, compression, box, chromaticities, end: at + 1 };
}

/** The channels that are the picture's colors and alpha: R, G, B and A, or Y and A. */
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
  if (!own) {
    throw new Error(
      'This OpenEXR file has no colors this reads (R, G and B, or Y).',
    );
  }
  const picked = rgb !== undefined ? ['R', 'G', 'B'] : ['Y', 'Y', 'Y'];
  const colors = picked.map((c) => own.get(c) as Channel);
  const alpha = own.get('A') ?? null;
  for (const channel of [...colors, ...(alpha ? [alpha] : [])]) {
    if (channel.type !== HALF && channel.type !== FLOAT) {
      throw new Error(
        'This OpenEXR file’s colors are whole numbers, which can’t be read as colors.',
      );
    }
  }
  return { colors, alpha };
}

/** OpenEXR's RLE: a negative count is that many bytes as they are, else count + 1 of the next byte. */
function rleDecode(packed: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  let o = 0;
  while (at < packed.length) {
    const count = (packed[at++] << 24) >> 24;
    if (count < 0) {
      const n = -count;
      if (o + n > size || at + n > packed.length) {
        throw new Error('This OpenEXR file’s RLE runs past its lines.');
      }
      out.set(packed.subarray(at, at + n), o);
      at += n;
      o += n;
    } else {
      const n = count + 1;
      if (o + n > size || at >= packed.length) {
        throw new Error('This OpenEXR file’s RLE runs past its lines.');
      }
      out.fill(packed[at++], o, o + n);
      o += n;
    }
  }
  if (o !== size) throw new Error('This OpenEXR file’s lines are cut short.');
  return out;
}

/** Undoes ZIP's and RLE's predictor (each byte the step from the one before, + 128) and byte split. */
function unsplit(bytes: Uint8Array): Uint8Array {
  for (let i = 1; i < bytes.length; i++) {
    bytes[i] = (bytes[i - 1] + bytes[i] - 128) & 255;
  }
  const out = new Uint8Array(bytes.length);
  const half = (bytes.length + 1) >> 1;
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[(i & 1 ? half : 0) + (i >> 1)];
  }
  return out;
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

/** An OpenEXR file's picture at its own precision: linear light, alpha straight. */
export async function decodeExr(
  file: Uint8Array,
  inflate: Inflate = (bytes, most) =>
    most === undefined ? platformInflate(bytes) : inflateAtMost(bytes, most),
): Promise<FloatPicture> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const header = readHeader(file, view);
  const { channels, compression, box } = header;
  const [xMin, yMin, xMax, yMax] = box;
  const width = xMax - xMin + 1;
  const height = yMax - yMin + 1;
  if (width <= 0 || height <= 0)
    throw new Error('The OpenEXR file has no picture.');
  // The channels sit one after another in each line, in the file's order.
  let lineBytes = 0;
  for (const channel of channels) {
    channel.at = lineBytes;
    lineBytes += channel.size * width;
  }
  const { colors, alpha } = colorsOf(channels);
  const lines = LINES[compression];
  const blocks = Math.ceil(height / lines);
  if (header.end + blocks * 8 > file.length) {
    throw new Error('This OpenEXR file is cut short.');
  }
  const half = halfTable();
  const data = new Float32Array(width * height * 4);
  if (!alpha) for (let i = 3; i < data.length; i += 4) data[i] = 1;
  const read = (
    line: Uint8Array,
    channel: Channel,
    y: number,
    offset: number,
  ) => {
    const samples = new DataView(
      line.buffer,
      line.byteOffset + channel.at,
      channel.size * width,
    );
    let to = y * width * 4 + offset;
    for (let x = 0; x < width; x++, to += 4) {
      data[to] =
        channel.type === HALF
          ? half[samples.getUint16(x * 2, true)]
          : samples.getFloat32(x * 4, true);
    }
  };
  // Blocks inflate a few at a time, so the file workers stay busy.
  const AHEAD = 16;
  const unpack = async (k: number) => {
    const offset = Number(view.getBigUint64(header.end + k * 8, true));
    if (offset + 8 > file.length)
      throw new Error('This OpenEXR file is cut short.');
    const y = view.getInt32(offset, true);
    const size = view.getInt32(offset + 4, true);
    const top = y - yMin;
    if (
      top < 0 ||
      top >= height ||
      size < 0 ||
      offset + 8 + size > file.length
    ) {
      throw new Error('This OpenEXR file is damaged.');
    }
    const count = Math.min(lines, height - top);
    const expected = count * lineBytes;
    const packed = file.subarray(offset + 8, offset + 8 + size);
    // A block that doesn't shrink is kept as it is.
    const raw =
      compression === 0 || size === expected
        ? packed
        : compression === 1
          ? unsplit(rleDecode(packed, expected))
          : unsplit(await inflate(packed, expected));
    if (raw.length !== expected)
      throw new Error('This OpenEXR file’s lines are cut short.');
    return { top, count, raw };
  };
  const pending = new Map<number, ReturnType<typeof unpack>>();
  let started = 0;
  for (let k = 0; k < blocks; k++) {
    while (started < blocks && started <= k + AHEAD) {
      const next = unpack(started);
      // Read in turn; one that fails early waits for its turn.
      next.catch(() => {});
      pending.set(started++, next);
    }
    const { top, count, raw } = await (pending.get(k) as ReturnType<
      typeof unpack
    >);
    pending.delete(k);
    for (let line = 0; line < count; line++) {
      const bytes = raw.subarray(line * lineBytes, (line + 1) * lineBytes);
      for (let c = 0; c < 3; c++) read(bytes, colors[c], top + line, c);
      if (alpha) read(bytes, alpha, top + line, 3);
    }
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
  return picture;
}
