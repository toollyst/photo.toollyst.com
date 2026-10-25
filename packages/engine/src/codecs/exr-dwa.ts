import { halfOf, halfTable } from './exr';
import type { ExrBlock } from './exr-blocks';
import { huffmanDecode } from './exr-piz';
import type { Inflate } from './tiff';

/*
 * OpenEXR's DWAA and DWAB (DreamWorks Animation's lossy compression, as
 * Nuke and Resolve write it; OpenEXR's DwaCompressor): a block (32 lines
 * for DWAA, 256 for DWAB) holds each channel by how its name classes it.
 * Colors (R, G, B, Y, BY, RY, and the legacy names) are lossy: in 8 × 8
 * squares, each a DC value and 63 AC values in zig-zag order, half
 * floats, the AC run-length coded (0xff00 ends a square, 0xffNN skips NN
 * zeros) and Huffman coded (PIZ's) or zipped, the DC zipped after ZIP's
 * byte split and predictor. An inverse DCT makes the samples back, R, G
 * and B of one layer from Y'CbCr (Rec. 709's matrix), then OpenEXR's
 * curve (gamma 2.2 below 1, a log above) back to linear light. Alpha is
 * run-length coded byte plane by byte plane and zipped; any other channel
 * is zipped as it is. The arithmetic is OpenEXR's scalar code's, in 32-bit
 * floats, so the halves come out as OpenEXR's do. Pure but for the
 * inflate, which the caller gives.
 */

const LOSSY_DCT = 1;
const RLE = 2;

/** Which channels a block compresses how: by name (after the last "."), pixel type and case. */
type Rule = {
  suffix: string;
  scheme: number;
  type: number;
  /** R, G or B of a layer's Y'CbCr (0–2), else −1. */
  csc: number;
  anyCase: boolean;
};

const rule = (
  suffix: string,
  scheme: number,
  types: number[],
  csc: number,
  anyCase: boolean,
): Rule[] => types.map((type) => ({ suffix, scheme, type, csc, anyCase }));

const HALF_FLOAT = [1, 2];
const ALL = [0, 1, 2];

/** The rules a block of version 0 or 1 goes by (version 2 writes its own). */
const LEGACY_RULES: Rule[] = [
  ...rule('r', LOSSY_DCT, HALF_FLOAT, 0, true),
  ...rule('red', LOSSY_DCT, HALF_FLOAT, 0, true),
  ...rule('g', LOSSY_DCT, HALF_FLOAT, 1, true),
  ...rule('grn', LOSSY_DCT, HALF_FLOAT, 1, true),
  ...rule('green', LOSSY_DCT, HALF_FLOAT, 1, true),
  ...rule('b', LOSSY_DCT, HALF_FLOAT, 2, true),
  ...rule('blu', LOSSY_DCT, HALF_FLOAT, 2, true),
  ...rule('blue', LOSSY_DCT, HALF_FLOAT, 2, true),
  ...rule('y', LOSSY_DCT, HALF_FLOAT, -1, true),
  ...rule('by', LOSSY_DCT, HALF_FLOAT, -1, true),
  ...rule('ry', LOSSY_DCT, HALF_FLOAT, -1, true),
  ...rule('a', RLE, ALL, -1, true),
];

const damaged = () => new Error('This OpenEXR file’s DWA data is damaged.');

/** The rules a block of version 2 lists: their size (with its own 2 bytes), then each rule. */
function readRules(
  bytes: Uint8Array,
  at: number,
): { rules: Rule[]; end: number } {
  if (at + 2 > bytes.length) throw damaged();
  const size = bytes[at] | (bytes[at + 1] << 8);
  const end = at + size;
  if (size < 2 || end > bytes.length) throw damaged();
  const rules: Rule[] = [];
  let p = at + 2;
  while (p < end) {
    let zero = p;
    while (zero < end && bytes[zero] !== 0) zero++;
    // A name of at most 128 letters, its 0, then the scheme and the type.
    if (zero - p > 128 || zero + 3 > end) throw damaged();
    const suffix = String.fromCharCode(...bytes.subarray(p, zero));
    const value = bytes[zero + 1];
    const type = bytes[zero + 2];
    const csc = (value >> 4) - 1;
    const scheme = (value >> 2) & 3;
    if (csc < -1 || csc >= 3 || scheme >= 3 || type > 2) throw damaged();
    rules.push({ suffix, scheme, type, csc, anyCase: (value & 1) === 1 });
    p = zero + 3;
  }
  return { rules, end };
}

const matches = (rule: Rule, suffix: string, type: number) =>
  rule.type === type &&
  (rule.anyCase
    ? rule.suffix.toLowerCase() === suffix.toLowerCase()
    : rule.suffix === suffix);

/** OpenEXR's RLE alone (no predictor): a negative count is that many bytes as they are, else count + 1 of the next. */
function rleBytes(packed: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  let o = 0;
  while (at < packed.length) {
    const count = (packed[at++] << 24) >> 24;
    if (count < 0) {
      if (at - count > packed.length || o - count > size) throw damaged();
      out.set(packed.subarray(at, at - count), o);
      at -= count;
      o -= count;
    } else {
      if (at >= packed.length || o + count + 1 > size) throw damaged();
      out.fill(packed[at++], o, o + count + 1);
      o += count + 1;
    }
  }
  if (o !== size) throw damaged();
  return out;
}

/** ZIP's predictor and byte split undone: each byte the step from the one before, + 128; then the halves interleaved. */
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

/** Little-endian 16-bit words. */
function words(bytes: Uint8Array, count: number): Uint16Array {
  if (bytes.length !== count * 2) throw damaged();
  const out = new Uint16Array(count);
  for (let i = 0; i < count; i++)
    out[i] = bytes[2 * i] | (bytes[2 * i + 1] << 8);
  return out;
}

const f = Math.fround;

let toLinearTable: Uint16Array | null = null;

/**
 * OpenEXR's dwaCompressorToLinear, made as its generator makes it: a half
 * (the encoded value) to the half of its light: |x|^2.2 up to 1, else
 * (e^2.2)^(|x| − 1), the sign kept; infinities and NaN to 0.
 */
export function dwaToLinear(): Uint16Array {
  if (toLinearTable) return toLinearTable;
  const halves = halfTable();
  const table = new Uint16Array(65536);
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: OpenEXR's own e, for its table
  const logBase = f(2.7182818 ** 2.2);
  const power = f(2.2);
  for (let h = 1; h < 65536; h++) {
    if ((h & 0x7c00) === 0x7c00) continue;
    const value = halves[h];
    const size = Math.abs(value);
    const light = size <= 1 ? f(size ** power) : f(logBase ** f(size - 1));
    table[h] = halfOf(value < 0 ? -light : light);
  }
  toLinearTable = table;
  return table;
}

/** Where each zig-zag place's coefficient sits in the 8 × 8 square (row by row). */
const ZIGZAG = [
  0, 1, 5, 6, 14, 15, 27, 28, 2, 4, 7, 13, 16, 26, 29, 42, 3, 8, 12, 17, 25, 30,
  41, 43, 9, 11, 18, 24, 31, 40, 44, 53, 10, 19, 23, 32, 39, 45, 52, 54, 20, 22,
  33, 38, 46, 51, 55, 60, 21, 34, 37, 47, 50, 56, 59, 61, 35, 36, 48, 49, 57,
  58, 62, 63,
];

// The inverse DCT's constants, as OpenEXR works them out (π as 3.14159).
// biome-ignore lint/suspicious/noApproximativeNumericConstant: OpenEXR's own π, for its numbers
const PI = f(3.14159);
const A = f(0.5 * f(Math.cos(f(PI / 4))));
const B = f(0.5 * f(Math.cos(f(PI / 16))));
const C = f(0.5 * f(Math.cos(f(PI / 8))));
const D = f(0.5 * f(Math.cos(f(f(3 * PI) / 16))));
const E = f(0.5 * f(Math.cos(f(f(5 * PI) / 16))));
const F = f(0.5 * f(Math.cos(f(f(3 * PI) / 8))));
const G = f(0.5 * f(Math.cos(f(f(7 * PI) / 16))));
const DC_ONLY = f(0.3535536);

// Rec. 709's Y'CbCr back to R'G'B', OpenEXR's 32-bit constants.
const CR_R = f(1.5747);
const CB_G = f(0.1873);
const CR_G = f(0.4682);
const CB_B = f(1.8556);

/** One pass of the 8-point inverse DCT over 8 values `step` apart from `at`, in place. */
function inverse8(data: Float32Array, at: number, step: number) {
  const y0 = data[at];
  const y1 = data[at + step];
  const y2 = data[at + 2 * step];
  const y3 = data[at + 3 * step];
  const y4 = data[at + 4 * step];
  const y5 = data[at + 5 * step];
  const y6 = data[at + 6 * step];
  const y7 = data[at + 7 * step];
  const alpha0 = f(C * y2);
  const alpha1 = f(F * y2);
  const alpha2 = f(C * y6);
  const alpha3 = f(F * y6);
  const beta0 = f(f(f(f(B * y1) + f(D * y3)) + f(E * y5)) + f(G * y7));
  const beta1 = f(f(f(f(D * y1) - f(G * y3)) - f(B * y5)) - f(E * y7));
  const beta2 = f(f(f(f(E * y1) - f(B * y3)) + f(G * y5)) + f(D * y7));
  const beta3 = f(f(f(f(G * y1) - f(E * y3)) + f(D * y5)) - f(B * y7));
  const theta0 = f(A * f(y0 + y4));
  const theta3 = f(A * f(y0 - y4));
  const theta1 = f(alpha0 + alpha3);
  const theta2 = f(alpha1 - alpha2);
  const gamma0 = f(theta0 + theta1);
  const gamma1 = f(theta3 + theta2);
  const gamma2 = f(theta3 - theta2);
  const gamma3 = f(theta0 - theta1);
  data[at] = gamma0 + beta0;
  data[at + step] = gamma1 + beta1;
  data[at + 2 * step] = gamma2 + beta2;
  data[at + 3 * step] = gamma3 + beta3;
  data[at + 4 * step] = gamma3 - beta3;
  data[at + 5 * step] = gamma2 - beta2;
  data[at + 6 * step] = gamma1 - beta1;
  data[at + 7 * step] = gamma0 - beta0;
}

/** The 8 × 8 inverse DCT in place: rows, then columns. */
function inverseDct(data: Float32Array) {
  for (let row = 0; row < 8; row++) inverse8(data, row * 8, 1);
  for (let column = 0; column < 8; column++) inverse8(data, column, 8);
}

/** A channel of the block, as the decoder writes it. */
type Plane = {
  /** Where each of the block's lines of this channel starts in the output. */
  rows: number[];
  type: number;
  /** Its halves, line by line, before they go out (`width` × `lines`). */
  halves: Uint16Array;
};

/**
 * Lossy DCT squares of one channel, or three (R, G, B from Y'CbCr): their
 * DC values from `dc` (each channel's run after the other's), their AC
 * from `ac` square by square, each channel in turn. Returns how many of
 * each it took.
 */
function decodeSquares(
  planes: Plane[],
  width: number,
  lines: number,
  ac: Uint16Array,
  acAt: number,
  dc: Uint16Array,
  dcAt: number,
  toLinear: Uint16Array | null,
): { ac: number; dc: number } {
  const across = Math.ceil(width / 8);
  const down = Math.ceil(lines / 8);
  const squares = across * down;
  const count = planes.length;
  if (dcAt + count * squares > dc.length) throw damaged();
  const halves = halfTable();
  const data = planes.map(() => new Float32Array(64));
  let a = acAt;
  for (let by = 0; by < down; by++) {
    for (let bx = 0; bx < across; bx++) {
      let allConstant = true;
      for (let c = 0; c < count; c++) {
        const zig = new Uint16Array(64);
        zig[0] = dc[dcAt + c * squares + by * across + bx];
        let place = 1;
        let last = 0;
        while (place < 64) {
          if (a >= ac.length) throw damaged();
          const value = ac[a++];
          if (value === 0xff00) place = 64;
          else if (value >> 8 === 0xff) place += value & 0xff;
          else {
            last = place;
            zig[place++] = value;
          }
        }
        const square = data[c];
        if (last === 0) {
          square.fill(f(f(halves[zig[0]] * DC_ONLY) * DC_ONLY));
        } else {
          for (let i = 0; i < 64; i++) square[i] = halves[zig[ZIGZAG[i]]];
          inverseDct(square);
          allConstant = false;
        }
      }
      if (count === 3) {
        // Y'CbCr to R'G'B' (Rec. 709's matrix), in place; a square of one
        // value each only at its first.
        const [r, g, b] = data;
        const n = allConstant ? 1 : 64;
        for (let i = 0; i < n; i++) {
          const luma = r[i];
          const cb = g[i];
          const cr = b[i];
          r[i] = luma + f(CR_R * cr);
          g[i] = f(luma - f(CB_G * cb)) - f(CR_G * cr);
          b[i] = luma + f(CB_B * cb);
        }
        if (allConstant) for (const square of data) square.fill(square[0]);
      }
      // Into the planes, as halves, back to linear light.
      const maxY = Math.min(8, lines - by * 8);
      const maxX = Math.min(8, width - bx * 8);
      for (let c = 0; c < count; c++) {
        const square = data[c];
        const out = planes[c].halves;
        for (let y = 0; y < maxY; y++) {
          const row = (by * 8 + y) * width + bx * 8;
          for (let x = 0; x < maxX; x++) {
            const h = halfOf(square[y * 8 + x]);
            out[row + x] = toLinear ? toLinear[h] : h;
          }
        }
      }
    }
  }
  return { ac: a - acAt, dc: count * squares };
}

/** The 11 sizes a DWA block starts with, little-endian 64-bit. */
const SIZES = 11;

/**
 * A DWAA or DWAB block uncompressed, as the file lays one out
 * uncompressed (`expected` bytes): line by line, each channel in turn.
 */
export async function dwaDecode(
  packed: Uint8Array,
  block: ExrBlock,
  expected: number,
  inflate: Inflate,
): Promise<Uint8Array> {
  const { width, lines, channels } = block;
  if (packed.length < SIZES * 8) throw damaged();
  const view = new DataView(packed.buffer, packed.byteOffset, packed.length);
  const sizes = Array.from({ length: SIZES }, (_, k) => {
    const value = view.getBigUint64(k * 8, true);
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw damaged();
    return Number(value);
  });
  const [
    version,
    unknownRaw,
    unknownPacked,
    acPacked,
    dcPacked,
    rlePacked,
    rleUnpacked,
    rleRaw,
    acCount,
    dcCount,
    acCompression,
  ] = sizes;
  if (version > 2) {
    throw new Error(
      'This OpenEXR file’s DWA version is newer than this reads.',
    );
  }
  // Never more than the block holds: what is made to fit it is no larger.
  const squares = Math.ceil(width / 8) * Math.ceil(lines / 8) * channels.length;
  if (
    unknownRaw > expected ||
    rleRaw > expected ||
    rleUnpacked > 2 * expected + 2 ||
    acCount > 63 * squares ||
    dcCount > squares
  ) {
    throw damaged();
  }
  let at = SIZES * 8;
  let rules = LEGACY_RULES;
  if (version >= 2) {
    const read = readRules(packed, at);
    rules = read.rules;
    at = read.end;
  }
  const unknownAt = at;
  const acAt = unknownAt + unknownPacked;
  const dcAt = acAt + acPacked;
  const rleAt = dcAt + dcPacked;
  if (rleAt + rlePacked > packed.length) throw damaged();

  // Each channel's scheme (the last rule that fits wins), and the layers
  // whose R, G and B are all lossy go together.
  const schemes = channels.map(() => 0);
  const layers = new Map<string, number[]>();
  channels.forEach((channel, c) => {
    const name = channel.name ?? '';
    const dot = name.lastIndexOf('.');
    const suffix = dot < 0 ? name : name.slice(dot + 1);
    const prefix = name.slice(0, dot + 1);
    let layer = layers.get(prefix);
    if (!layer) {
      layer = [-1, -1, -1];
      layers.set(prefix, layer);
    }
    for (const each of rules) {
      if (!matches(each, suffix, channel.type)) continue;
      schemes[c] = each.scheme;
      if (each.csc >= 0) layer[each.csc] = c;
    }
  });
  const sets = [...layers.values()].filter((layer) =>
    layer.every((c) => c >= 0),
  );

  // The planes of the parts not lossy: the zipped ones as they are, the
  // run-length coded ones a byte plane at a time; each channel's after the
  // one before of its scheme.
  const pixels = width * lines;
  const unknown =
    unknownPacked > 0
      ? await inflate(packed.subarray(unknownAt, acAt), unknownRaw)
      : new Uint8Array(0);
  if (unknownPacked > 0 && unknown.length !== unknownRaw) throw damaged();
  let rle: Uint8Array = new Uint8Array(0);
  if (rleRaw > 0) {
    const unpacked = await inflate(
      packed.subarray(rleAt, rleAt + rlePacked),
      rleUnpacked,
    );
    if (unpacked.length !== rleUnpacked) throw damaged();
    rle = rleBytes(unpacked, rleRaw);
  }
  let ac: Uint16Array = new Uint16Array(0);
  if (acPacked > 0) {
    const coded = packed.subarray(acAt, dcAt);
    if (acCompression === 0) {
      ac = new Uint16Array(acCount);
      try {
        huffmanDecode(coded, ac);
      } catch {
        throw damaged();
      }
    } else if (acCompression === 1) {
      ac = words(await inflate(coded, acCount * 2), acCount);
    } else {
      throw damaged();
    }
  }
  let dc: Uint16Array = new Uint16Array(0);
  if (dcPacked > 0) {
    dc = words(
      unsplit(await inflate(packed.subarray(dcAt, rleAt), dcCount * 2)),
      dcCount,
    );
  } else if (dcCount !== 0) {
    throw damaged();
  }

  const out = new Uint8Array(expected);
  const outView = new DataView(out.buffer);
  const lineBytes = channels.reduce((n, c) => n + c.size * width, 0);
  const starts: number[] = [];
  let start = 0;
  for (const channel of channels) {
    starts.push(start);
    start += channel.size * width;
  }
  if (lines * lineBytes !== expected) throw damaged();
  const rowsOf = (c: number) =>
    Array.from({ length: lines }, (_, y) => y * lineBytes + starts[c]);
  const done = channels.map(() => false);
  const toLinear = dwaToLinear();

  /** A lossy plane's halves out, as halves or floats. */
  const write = (c: number, plane: Plane) => {
    const halves = halfTable();
    for (let y = 0; y < lines; y++) {
      let o = plane.rows[y];
      for (let x = 0; x < width; x++) {
        const h = plane.halves[y * width + x];
        if (plane.type === 2) {
          outView.setFloat32(o, halves[h], true);
          o += 4;
        } else {
          outView.setUint16(o, h, true);
          o += 2;
        }
      }
    }
    done[c] = true;
  };
  const planeOf = (c: number): Plane => ({
    rows: rowsOf(c),
    type: channels[c].type,
    halves: new Uint16Array(pixels),
  });

  let acUsed = 0;
  let dcUsed = 0;
  for (const set of sets) {
    if (set.some((c) => schemes[c] !== LOSSY_DCT)) throw damaged();
    const planes = set.map(planeOf);
    const used = decodeSquares(
      planes,
      width,
      lines,
      ac,
      acUsed,
      dc,
      dcUsed,
      toLinear,
    );
    acUsed += used.ac;
    dcUsed += used.dc;
    for (const [k, c] of set.entries()) write(c, planes[k]);
  }
  let unknownUsed = 0;
  let rleUsed = 0;
  for (let c = 0; c < channels.length; c++) {
    if (done[c]) continue;
    const channel = channels[c];
    const rows = rowsOf(c);
    const bytes = channel.size * width;
    if (schemes[c] === LOSSY_DCT) {
      const plane = planeOf(c);
      const used = decodeSquares(
        [plane],
        width,
        lines,
        ac,
        acUsed,
        dc,
        dcUsed,
        channel.linear ? null : toLinear,
      );
      acUsed += used.ac;
      dcUsed += used.dc;
      write(c, plane);
    } else if (schemes[c] === RLE) {
      const size = channel.size;
      if (rleUsed + pixels * size > rle.length) throw damaged();
      for (let y = 0; y < lines; y++) {
        for (let x = 0; x < width; x++) {
          for (let b = 0; b < size; b++) {
            out[rows[y] + x * size + b] =
              rle[rleUsed + b * pixels + y * width + x];
          }
        }
      }
      rleUsed += pixels * size;
    } else {
      if (unknownUsed + bytes * lines > unknown.length) throw damaged();
      for (let y = 0; y < lines; y++) {
        out.set(unknown.subarray(unknownUsed, unknownUsed + bytes), rows[y]);
        unknownUsed += bytes;
      }
    }
    done[c] = true;
  }
  return out;
}
