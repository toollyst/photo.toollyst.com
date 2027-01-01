import type { FloatPicture } from './float-picture';
import type { PackedDecode } from './jp2-file';
import { decodeLosslessJpeg, isLosslessJpeg } from './jpeg-lossless';

/*
 * DICOM, medicine's pictures: the first of a file's frames as its own
 * window shows it (its center and width, else from its darkest to its
 * brightest), gray from up to 32 bits, RGB, luma and chroma, or a palette.
 * Plain, RLE and lossless JPEG are read here; JPEG, JPEG 2000 and JPEG-LS
 * by the decoders the caller gives. Nothing of who it is of is read.
 * Pure but for those.
 */

export type DicomDecoders = {
  /** A JPEG's pixels as straight RGBA bytes. */
  jpeg: (
    bytes: Uint8Array,
  ) => Promise<{ width: number; height: number; data: ArrayLike<number> }>;
  jp2: PackedDecode;
  jls: PackedDecode;
};

export const isDicom = (bytes: Uint8Array) =>
  bytes.length > 132 &&
  bytes[128] === 0x44 &&
  bytes[129] === 0x49 &&
  bytes[130] === 0x43 &&
  bytes[131] === 0x4d;

const BROKEN = 'This DICOM file is broken.';

/** Value kinds whose length takes four bytes. */
const LONG = [
  'OB',
  'OD',
  'OF',
  'OL',
  'OV',
  'OW',
  'SQ',
  'SV',
  'UC',
  'UN',
  'UR',
  'UT',
  'UV',
];
const UNKNOWN = 0xffffffff;
const ITEM = 0xfffee000;
const ITEM_END = 0xfffee00d;
const SEQUENCE_END = 0xfffee0dd;
const PIXELS = 0x7fe00010;

/** Where its value is, and its kind where that is said. */
type Element = { at: number; length: number; kind: string };

/** The elements of a data set, by tag: those this needs are all at its top. */
function readSet(
  bytes: Uint8Array,
  from: number,
  little: boolean,
  explicit: boolean,
  /** Stops before the first tag this is true of. */
  ends?: (tag: number) => boolean,
): { elements: Map<number, Element>; at: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const elements = new Map<number, Element>();
  const tagAt = (at: number) =>
    view.getUint16(at, little) * 0x10000 + view.getUint16(at + 2, little);
  const head = (at: number) => {
    const tag = tagAt(at);
    if (!explicit || tag >>> 16 === 0xfffe) {
      return {
        tag,
        kind: '',
        length: view.getUint32(at + 4, little),
        body: at + 8,
      };
    }
    const kind = String.fromCharCode(bytes[at + 4], bytes[at + 5]);
    // A kind that is none is read as the longest are: some write them so.
    if (LONG.includes(kind)) {
      return {
        tag,
        kind,
        length: view.getUint32(at + 8, little),
        body: at + 12,
      };
    }
    return {
      tag,
      kind,
      length: view.getUint16(at + 6, little),
      body: at + 8,
    };
  };
  /** Past a sequence of no said length. */
  const skip = (at: number, depth = 0): number => {
    if (depth > 32) throw new Error(BROKEN);
    while (at + 8 <= bytes.length) {
      const { tag, length, body } = head(at);
      if (tag === SEQUENCE_END || tag === ITEM_END) return body;
      if (length === UNKNOWN) at = skip(body, depth + 1);
      else at = body + length;
    }
    return bytes.length;
  };
  let at = from;
  while (at + 8 <= bytes.length) {
    if (ends?.(tagAt(at))) break;
    const { tag, kind, length, body } = head(at);
    if (tag === PIXELS) {
      elements.set(tag, { at: body, length, kind });
      break;
    }
    if (length === UNKNOWN) at = skip(body);
    else {
      elements.set(tag, { at: body, length, kind });
      at = body + length;
    }
  }
  return { elements, at };
}

/** The first frame's packed bytes, its pieces joined. */
function firstFrame(
  bytes: Uint8Array,
  from: number,
  little: boolean,
  frames: number,
): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pieces: { start: number; bytes: Uint8Array }[] = [];
  let table: Uint8Array | null = null;
  let begin = 0;
  for (let at = from; at + 8 <= bytes.length; ) {
    const tag =
      view.getUint16(at, little) * 0x10000 + view.getUint16(at + 2, little);
    const length = view.getUint32(at + 4, little);
    if (tag !== ITEM || length === UNKNOWN) break;
    const piece = bytes.subarray(at + 8, at + 8 + length);
    if (!table) {
      table = piece;
      begin = at + 8 + length;
    } else pieces.push({ start: at - begin, bytes: piece });
    at += 8 + length;
  }
  if (!pieces.length || !table) throw new Error(BROKEN);
  let mine = pieces;
  if (frames > 1) {
    const offsets = new DataView(table.buffer, table.byteOffset, table.length);
    const next = table.length >= 8 ? offsets.getUint32(4, little) : 0;
    mine = next ? pieces.filter(({ start }) => start < next) : [pieces[0]];
  }
  const joined = new Uint8Array(
    mine.reduce((sum, { bytes: piece }) => sum + piece.length, 0),
  );
  let to = 0;
  for (const { bytes: piece } of mine) {
    joined.set(piece, to);
    to += piece.length;
  }
  return joined;
}

/** RLE Lossless: a plane of each byte of each sample, each packed as PackBits. Little-endian, samples side by side. */
function unpackRle(
  packed: Uint8Array,
  count: number,
  channels: number,
  size: number,
): Uint8Array {
  const view = new DataView(packed.buffer, packed.byteOffset, packed.length);
  const planes = view.getUint32(0, true);
  if (planes !== channels * size) throw new Error(BROKEN);
  const out = new Uint8Array(count * channels * size);
  for (let plane = 0; plane < planes; plane++) {
    const channel = Math.floor(plane / size);
    // The most significant first.
    const byte = size - 1 - (plane % size);
    let at = view.getUint32(4 + plane * 4, true);
    const end =
      plane + 1 < planes ? view.getUint32(8 + plane * 4, true) : packed.length;
    let n = 0;
    while (n < count && at < end) {
      const head = packed[at++];
      if (head < 128) {
        for (let i = 0; i <= head && n < count; i++) {
          out[(n++ * channels + channel) * size + byte] = packed[at++];
        }
      } else if (head > 128) {
        const value = packed[at++];
        for (let i = 0; i < 257 - head && n < count; i++) {
          out[(n++ * channels + channel) * size + byte] = value;
        }
      }
    }
  }
  return out;
}

/**
 * A JPEG that says which colors it has: without a word a decoder takes
 * three planes for luma and chroma, and here the file around it knows. One
 * that says so itself (Adobe's marker, or JFIF's) is believed.
 */
function saysColors(jpeg: Uint8Array, isRgb: boolean): Uint8Array {
  for (let at = 2; at + 4 < jpeg.length && jpeg[at] === 0xff; ) {
    const marker = jpeg[at + 1];
    const length = (jpeg[at + 2] << 8) | jpeg[at + 3];
    // Adobe's cut short doesn't get to say it.
    if (marker === 0xe0 || (marker === 0xee && length >= 14)) return jpeg;
    if (marker === 0xda) break;
    at += 2 + length;
  }
  // biome-ignore format: a marker as its bytes
  const adobe = [0xff, 0xee, 0, 14, 0x41, 0x64, 0x6f, 0x62, 0x65, 0, 100, 0, 0, 0, 0, isRgb ? 0 : 1];
  const out = new Uint8Array(jpeg.length + adobe.length);
  out.set(jpeg.subarray(0, 2));
  out.set(adobe, 2);
  out.set(jpeg.subarray(2), 2 + adobe.length);
  return out;
}

/** How a frame is packed, by its transfer syntax (what follows 1.2.840.10008.1.2). */
const SYNTAX = '1.2.840.10008.1.2';

/** What a transfer syntax that isn't read is called. */
const NAMES: Record<string, string> = {
  '.4.51': 'JPEG of 12 bits',
  '.4.100': 'MPEG-2',
  '.4.101': 'MPEG-2',
  '.4.102': 'H.264',
  '.4.103': 'H.264',
  '.4.107': 'HEVC',
  '.4.108': 'HEVC',
};

type Samples = { channels: number; bits: number; read: (i: number) => number };

export async function decodeDicom(
  file: Uint8Array,
  inflate: (bytes: Uint8Array) => Promise<Uint8Array>,
  decoders: DicomDecoders,
): Promise<FloatPicture> {
  if (!isDicom(file)) throw new Error('This is not a DICOM file.');
  const textOf = (bytes: Uint8Array, { at, length }: Element) =>
    String.fromCharCode(...bytes.subarray(at, at + length)).replace(
      /[\0\s]+$/,
      '',
    );
  const meta = readSet(file, 132, true, true, (tag) => tag >>> 16 !== 2);
  const named = meta.elements.get(0x00020010);
  const syntax = named ? textOf(file, named).slice(SYNTAX.length) : '';
  let bytes = file;
  let from = meta.at;
  if (syntax === '.1.99') {
    bytes = await inflate(file.subarray(meta.at));
    from = 0;
  }
  const little = syntax !== '.2';
  // Whether kinds are said is seen, not believed: some files say it wrong.
  const isExplicit = [4, 5].every(
    (i) => bytes[from + i] >= 0x41 && bytes[from + i] <= 0x5a,
  );
  const { elements } = readSet(bytes, from, little, isExplicit);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const number = (tag: number, or = 0) => {
    const found = elements.get(tag);
    return found && found.length >= 2 ? view.getUint16(found.at, little) : or;
  };
  const text = (tag: number) => {
    const found = elements.get(tag);
    return found ? textOf(bytes, found) : '';
  };
  const decimal = (tag: number) => {
    const value = Number.parseFloat(text(tag).split('\\')[0]);
    return Number.isFinite(value) ? value : null;
  };
  const height = number(0x00280010);
  const width = number(0x00280011);
  const pixels = elements.get(PIXELS);
  if (!width || !height || !pixels) {
    throw new Error('This DICOM file has no picture.');
  }
  const count = width * height;
  const channels = number(0x00280002, 1);
  const kind = text(0x00280004);
  const allocated = number(0x00280100, 8);
  const stored = number(0x00280101, allocated);
  const high = number(0x00280102, stored - 1);
  const isSigned = number(0x00280103) === 1;
  const isPlanar = number(0x00280006) === 1;
  const frames = Number.parseInt(text(0x00280008), 10) || 1;

  /** A stored number: its bits out of those it lies in, below nought when it is. */
  const value = (raw: number) => {
    let n = raw;
    if (high + 1 < 32) n &= 2 ** (high + 1) - 1;
    n = (n >>> 0) >>> Math.max(0, high + 1 - stored);
    return isSigned && n >= 2 ** (stored - 1) ? n - 2 ** stored : n;
  };

  /** Numbers laid out plainly, `size` bytes each. */
  const plain = (
    of: Uint8Array,
    size: number,
    isLittle: boolean,
    planar: boolean,
  ): Samples => {
    const words = new DataView(of.buffer, of.byteOffset, of.byteLength);
    const index = (i: number) =>
      planar ? (i % channels) * count + Math.floor(i / channels) : i;
    return {
      channels,
      bits: stored,
      read: (i) => {
        const at = index(i) * size;
        if (at + size > of.length) return 0;
        return value(
          size === 1
            ? of[at]
            : size === 2
              ? words.getUint16(at, isLittle)
              : words.getUint32(at, isLittle),
        );
      },
    };
  };
  const packed = async (decode: PackedDecode, of: Uint8Array) => {
    const made = await decode(of);
    if (made.width !== width || made.height !== height) throw new Error(BROKEN);
    return {
      channels: made.channels,
      bits: made.bits,
      // Their bits: which of them are below nought is the file's to say.
      read: (i: number) => {
        const n = (made.data[i] & (2 ** made.bits - 1)) >>> 0;
        return isSigned && n >= 2 ** (made.bits - 1) ? n - 2 ** made.bits : n;
      },
    };
  };

  let samples: Samples;
  /** The colors are RGB already, whatever the file calls them. */
  let isRgb = kind === 'RGB';
  const packedBytes = () => firstFrame(bytes, pixels.at, little, frames);
  const size = allocated / 8;
  if (pixels.length !== UNKNOWN) {
    let own = bytes.subarray(
      pixels.at,
      Math.min(bytes.length, pixels.at + pixels.length),
    );
    if (!little && pixels.kind === 'OW' && allocated <= 8) {
      // Bytes in words, the words the other way round.
      own = own.slice();
      for (let i = 0; i + 1 < own.length; i += 2) {
        [own[i], own[i + 1]] = [own[i + 1], own[i]];
      }
    }
    if (allocated === 1) {
      samples = {
        channels: 1,
        bits: 1,
        read: (i) => (own[i >> 3] >> (i & 7)) & 1,
      };
    } else if (kind === 'YBR_FULL_422' && allocated === 8) {
      // Two lumas, then the chroma both have.
      samples = {
        channels: 3,
        bits: 8,
        read: (i) => {
          const n = Math.floor(i / 3);
          const pair = (n >> 1) * 4;
          return own[pair + (i % 3 ? 1 + (i % 3) : n & 1)] ?? 0;
        },
      };
    } else if ([1, 2, 4].includes(size)) {
      samples = plain(own, size, little, isPlanar && channels > 1);
    } else throw new Error(BROKEN);
  } else if (syntax === '.5') {
    samples = plain(
      unpackRle(packedBytes(), count, channels, size),
      size,
      true,
      false,
    );
  } else if (syntax.startsWith('.4.9')) {
    samples = await packed(decoders.jp2, packedBytes());
    isRgb ||= kind.startsWith('YBR_RCT') || kind.startsWith('YBR_ICT');
  } else if (syntax.startsWith('.4.8')) {
    samples = await packed(decoders.jls, packedBytes());
  } else if (syntax.startsWith('.4.') && !NAMES[syntax]) {
    const jpeg = packedBytes();
    if (isLosslessJpeg(jpeg)) {
      const made = decodeLosslessJpeg(jpeg);
      if (made.width !== width || made.height !== height) {
        throw new Error(BROKEN);
      }
      samples = {
        channels: made.channels,
        bits: stored,
        read: (i) => value(made.data[i]),
      };
    } else {
      const made = await decoders.jpeg(
        channels === 3 ? saysColors(jpeg, isRgb) : jpeg,
      );
      if (made.width !== width || made.height !== height) {
        throw new Error(BROKEN);
      }
      isRgb = channels === 3;
      samples = {
        channels,
        bits: 8,
        read: (i) => made.data[Math.floor(i / channels) * 4 + (i % channels)],
      };
    }
  } else {
    throw new Error(
      `This DICOM picture is packed as ${NAMES[syntax] ?? 'something unknown'}, which isn’t read here.`,
    );
  }

  const data = new Float32Array(count * 4);
  const { read } = samples;
  if (kind === 'PALETTE COLOR') {
    const tables = [0x00281201, 0x00281202, 0x00281203].map((tag, c) => {
      const table = elements.get(tag);
      const said = elements.get(0x00281101 + c);
      if (!table || !said) throw new Error(BROKEN);
      const entries = view.getUint16(said.at, little) || 65536;
      const first = view.getUint16(said.at + 2, little);
      // Eight bits may lie in bytes, or each in a word of its own.
      const wide = table.length >= entries * 2;
      const deep = view.getUint16(said.at + 4, little) > 8;
      return (n: number) => {
        const entry = Math.min(entries - 1, Math.max(0, n - first));
        return wide
          ? view.getUint16(table.at + entry * 2, little) / (deep ? 65535 : 255)
          : bytes[table.at + entry] / 255;
      };
    });
    for (let n = 0; n < count; n++) {
      const entry = read(n * samples.channels);
      for (let c = 0; c < 3; c++) data[n * 4 + c] = tables[c](entry);
      data[n * 4 + 3] = 1;
    }
  } else if (samples.channels >= 3) {
    const top = 2 ** samples.bits - 1;
    for (let n = 0; n < count; n++) {
      const at = n * samples.channels;
      let [r, g, b] = [read(at) / top, read(at + 1) / top, read(at + 2) / top];
      if (!isRgb) {
        const [y, cb, cr] = [r, g - 128 / 255, b - 128 / 255];
        r = y + 1.402 * cr;
        g = y - 0.344136 * cb - 0.714136 * cr;
        b = y + 1.772 * cb;
      }
      data[n * 4] = Math.min(1, Math.max(0, r));
      data[n * 4 + 1] = Math.min(1, Math.max(0, g));
      data[n * 4 + 2] = Math.min(1, Math.max(0, b));
      data[n * 4 + 3] = 1;
    }
  } else {
    const slope = decimal(0x00281053) ?? 1;
    const lift = decimal(0x00281052) ?? 0;
    const center = decimal(0x00281050);
    const span = decimal(0x00281051);
    const grays = new Float64Array(count);
    let [low, highest] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (let n = 0; n < count; n++) {
      const gray = read(n * samples.channels) * slope + lift;
      grays[n] = gray;
      low = Math.min(low, gray);
      highest = Math.max(highest, gray);
    }
    if (center !== null && span !== null && span >= 1) {
      // The standard's own line from black to white (PS3.3 C.11.2.1.2).
      low = center - 0.5 - (span - 1) / 2;
      highest = low + Math.max(1e-6, span - 1);
    }
    const range = highest - low || 1;
    for (let n = 0; n < count; n++) {
      const gray = Math.min(1, Math.max(0, (grays[n] - low) / range));
      data.fill(kind === 'MONOCHROME1' ? 1 - gray : gray, n * 4, n * 4 + 3);
      data[n * 4 + 3] = 1;
    }
  }
  return {
    width,
    height,
    data,
    bits: samples.bits > 16 ? 32 : samples.bits > 8 ? 16 : 8,
    ...(frames > 1
      ? {
          skipped: ['the file’s other parts (only its first picture came in)'],
        }
      : {}),
  };
}
