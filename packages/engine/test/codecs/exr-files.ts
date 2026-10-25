import { deflateSync } from 'node:zlib';
import { halfOf } from '../../src/codecs/exr';

/*
 * OpenEXR files put together here by the spec (and OpenEXR's own
 * compressors, ImfPizCompressor, ImfPxr24Compressor, ImfB44Compressor,
 * ImfHuf, ImfWav, DwaCompressor), for what our writer doesn't make:
 * every compression,
 * tiles (with a mipmap's smaller levels after), several parts. For tests
 * only: bytes in code, never files kept.
 */

/** 0 UINT, 1 HALF, 2 FLOAT. */
export type PixelType = 0 | 1 | 2;

export type Plane = {
  name: string;
  type: PixelType;
  /** The sample at a pixel of the data window (UINT: a whole number). */
  value: (x: number, y: number) => number;
  /** B44's perceptually linear flag. */
  linear?: boolean;
};

export const NONE = 0;
export const RLE = 1;
export const ZIPS = 2;
export const ZIP = 3;
export const PIZ = 4;
export const PXR24 = 5;
export const B44 = 6;
export const B44A = 7;
export const DWAA = 8;
export const DWAB = 9;

const LINES = [1, 1, 1, 16, 32, 16, 32, 32, 32, 256];
const SIZES = [4, 2, 4];

/** Little-endian bytes, put together. */
class Bytes {
  parts: number[] = [];
  u8(...values: number[]) {
    this.all(values);
  }
  all(values: ArrayLike<number>) {
    for (let i = 0; i < values.length; i++) this.parts.push(values[i] & 255);
  }
  i32(value: number) {
    this.u8(value, value >> 8, value >> 16, value >>> 24);
  }
  u64(value: number) {
    this.i32(value % 2 ** 32);
    this.i32(Math.floor(value / 2 ** 32));
  }
  f32(value: number) {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, value, true);
    this.u8(...new Uint8Array(view.buffer));
  }
  text(value: string) {
    for (const c of value) this.u8(c.charCodeAt(0));
    this.u8(0);
  }
  attribute(name: string, type: string, write: (value: Bytes) => void) {
    const value = new Bytes();
    write(value);
    this.text(name);
    this.text(type);
    this.i32(value.parts.length);
    this.all(value.parts);
  }
  bytes() {
    return Uint8Array.from(this.parts);
  }
}

/** A block as the file lays it out uncompressed: line by line, each channel in turn. */
function rawBlock(
  planes: Plane[],
  x0: number,
  y0: number,
  width: number,
  lines: number,
): Uint8Array {
  const raw = new Bytes();
  for (let y = y0; y < y0 + lines; y++) {
    for (const plane of planes) {
      for (let x = x0; x < x0 + width; x++) {
        const value = plane.value(x, y);
        if (plane.type === 1) {
          const half = halfOf(value);
          raw.u8(half, half >> 8);
        } else if (plane.type === 2) raw.f32(value);
        else raw.i32(value);
      }
    }
  }
  return raw.bytes();
}

/** ZIP's and RLE's byte split and predictor. */
function split(raw: Uint8Array): Uint8Array {
  const out = new Uint8Array(raw.length);
  const half = (raw.length + 1) >> 1;
  for (let i = 0; i < raw.length; i++)
    out[(i & 1 ? half : 0) + (i >> 1)] = raw[i];
  for (let i = out.length - 1; i > 0; i--)
    out[i] = (out[i] - out[i - 1] + 128) & 255;
  return out;
}

/** OpenEXR's RLE. */
function rle(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  let at = 0;
  while (at < bytes.length) {
    let run = 1;
    while (
      at + run < bytes.length &&
      bytes[at + run] === bytes[at] &&
      run < 128
    )
      run++;
    if (run >= 3) {
      out.push(run - 1, bytes[at]);
      at += run;
      continue;
    }
    const from = at;
    while (
      at < bytes.length &&
      at - from < 127 &&
      !(bytes[at] === bytes[at + 1] && bytes[at] === bytes[at + 2])
    ) {
      at++;
    }
    if (at === from) at++;
    out.push(-(at - from) & 255, ...bytes.subarray(from, at));
  }
  return Uint8Array.from(out);
}

// ---- PIZ ------------------------------------------------------------------

/** Bits written top bit first. */
class Bits {
  bytes: number[] = [];
  count = 0;
  put(bits: number, value: number | bigint) {
    const v = BigInt(value);
    for (let i = bits - 1; i >= 0; i--) {
      if (this.count % 8 === 0) this.bytes.push(0);
      if ((v >> BigInt(i)) & 1n) {
        this.bytes[this.bytes.length - 1] |= 0x80 >> (this.count % 8);
      }
      this.count++;
    }
  }
}

/** Huffman code lengths for `freq` (symbols with none get 0): two queues, leaves sorted. */
function codeLengths(freq: number[]): number[] {
  const leaves = freq
    .map((f, symbol) => ({ f, symbol }))
    .filter(({ f }) => f > 0)
    .sort((a, b) => a.f - b.f);
  const lengths = new Array<number>(freq.length).fill(0);
  if (leaves.length === 1) {
    lengths[leaves[0].symbol] = 1;
    return lengths;
  }
  // Nodes: leaves first (0…n−1), then the joined ones; each its parent.
  const n = leaves.length;
  const weight = leaves.map(({ f }) => f);
  const parent: number[] = [];
  let leaf = 0;
  let joined = n;
  const take = () =>
    leaf < n && (joined >= weight.length || weight[leaf] <= weight[joined])
      ? leaf++
      : joined++;
  while (weight.length < 2 * n - 1) {
    const a = take();
    const b = take();
    parent[a] = weight.length;
    parent[b] = weight.length;
    weight.push(weight[a] + weight[b]);
  }
  const depth = new Array<number>(weight.length).fill(0);
  for (let node = weight.length - 2; node >= 0; node--) {
    depth[node] = depth[parent[node]] + 1;
  }
  leaves.forEach(({ symbol }, k) => {
    lengths[symbol] = depth[k];
  });
  return lengths;
}

/** hufCanonicalCodeTable. */
function canonical(lengths: number[]): bigint[] {
  const n = new Array<bigint>(59).fill(0n);
  for (const l of lengths) n[l]++;
  let c = 0n;
  for (let i = 58; i > 0; i--) {
    const nc = (c + n[i]) >> 1n;
    n[i] = c;
    c = nc;
  }
  return lengths.map((l) => (l > 0 ? n[l]++ : 0n));
}

/** hufCompress: OpenEXR's Huffman with its run code and packed table. */
function huffman(words: Uint16Array): Uint8Array {
  if (!words.length) return new Uint8Array(0);
  const freq = new Array<number>(65537).fill(0);
  for (const w of words) freq[w]++;
  let im = 0;
  while (!freq[im]) im++;
  let iM = 65535;
  while (!freq[iM]) iM--;
  // The run code: one more symbol, counted once.
  iM++;
  freq[iM] = 1;
  const lengths = codeLengths(freq);
  const codes = canonical(lengths);
  const table = new Bits();
  for (let s = im; s <= iM; s++) {
    const l = lengths[s];
    if (l === 0) {
      let zeros = 1;
      while (s < iM && zeros < 261 && lengths[s + 1] === 0) {
        s++;
        zeros++;
      }
      if (zeros >= 2) {
        if (zeros >= 6) {
          table.put(6, 63);
          table.put(8, zeros - 6);
        } else table.put(6, 59 + zeros - 2);
        continue;
      }
    }
    table.put(6, l);
  }
  const data = new Bits();
  const send = (s: number) => data.put(lengths[s], codes[s]);
  for (let i = 0; i < words.length; ) {
    let run = 1;
    while (i + run < words.length && words[i + run] === words[i] && run < 256)
      run++;
    send(words[i]);
    const more = run - 1;
    if (
      more > 0 &&
      lengths[words[i]] + lengths[iM] + 8 < lengths[words[i]] * more
    ) {
      send(iM);
      data.put(8, more);
    } else {
      for (let k = 0; k < more; k++) send(words[i]);
    }
    i += run;
  }
  const head = new Bytes();
  head.i32(im);
  head.i32(iM);
  head.i32(table.bytes.length);
  head.i32(data.count);
  head.i32(0);
  const out = new Bytes();
  out.all(head.parts);
  out.all(table.bytes);
  out.all(data.bytes);
  return out.bytes();
}

/** wenc14 / wenc16. */
function wenc(a: number, b: number, w14: boolean): [number, number] {
  if (w14) {
    const as = (a << 16) >> 16;
    const bs = (b << 16) >> 16;
    const ms = (as + bs) >> 1;
    const ds = as - bs;
    return [ms & 0xffff, ds & 0xffff];
  }
  const ao = (a + 0x8000) & 0xffff;
  let m = (ao + b) >> 1;
  let d = ao - b;
  if (d < 0) m = (m + 0x8000) & 0xffff;
  d &= 0xffff;
  return [m, d];
}

/** wav2Encode. */
function wav2Encode(
  w: Uint16Array,
  start: number,
  nx: number,
  ox: number,
  ny: number,
  oy: number,
  max: number,
) {
  const w14 = max < 1 << 14;
  const n = Math.min(nx, ny);
  let p = 1;
  let p2 = 2;
  while (p2 <= n) {
    let py = start;
    const ey = start + oy * (ny - p2);
    const oy1 = oy * p;
    const oy2 = oy * p2;
    const ox1 = ox * p;
    const ox2 = ox * p2;
    for (; py <= ey; py += oy2) {
      let px = py;
      const ex = py + ox * (nx - p2);
      for (; px <= ex; px += ox2) {
        const p01 = px + ox1;
        const p10 = px + oy1;
        const p11 = p10 + ox1;
        const [i00, i01] = wenc(w[px], w[p01], w14);
        const [i10, i11] = wenc(w[p10], w[p11], w14);
        [w[px], w[p10]] = wenc(i00, i10, w14);
        [w[p01], w[p11]] = wenc(i01, i11, w14);
      }
      if (nx & p) {
        const p10 = px + oy1;
        [w[px], w[p10]] = wenc(w[px], w[p10], w14);
      }
    }
    if (ny & p) {
      let px = py;
      const ex = py + ox * (nx - p2);
      for (; px <= ex; px += ox2) {
        const p01 = px + ox1;
        [w[px], w[p01]] = wenc(w[px], w[p01], w14);
      }
    }
    p = p2;
    p2 <<= 1;
  }
}

/** ImfPizCompressor's compress, on a raw block. */
function piz(raw: Uint8Array, planes: Plane[], width: number, lines: number) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const words = planes.map((p) => (width * SIZES[p.type]) / 2);
  const total = raw.length / 2;
  const w = new Uint16Array(total);
  const starts = words.map((_, c) =>
    words.slice(0, c).reduce((s, n) => s + n * lines, 0),
  );
  let at = 0;
  for (let y = 0; y < lines; y++) {
    planes.forEach((_, c) => {
      for (let x = 0; x < words[c]; x++, at += 2) {
        w[starts[c] + y * words[c] + x] = view.getUint16(at, true);
      }
    });
  }
  const bitmap = new Uint8Array(8192);
  for (const v of w) bitmap[v >> 3] |= 1 << (v & 7);
  bitmap[0] &= ~1;
  let minNonZero = 8191;
  let maxNonZero = 0;
  for (let i = 0; i < 8192; i++) {
    if (bitmap[i]) {
      minNonZero = Math.min(minNonZero, i);
      maxNonZero = Math.max(maxNonZero, i);
    }
  }
  const lut = new Uint16Array(65536);
  let k = 0;
  for (let i = 0; i < 65536; i++) {
    if (i === 0 || bitmap[i >> 3] & (1 << (i & 7))) lut[i] = k++;
  }
  const maxValue = k - 1;
  for (let i = 0; i < total; i++) w[i] = lut[w[i]];
  planes.forEach((plane, c) => {
    const lanes = SIZES[plane.type] / 2;
    for (let j = 0; j < lanes; j++) {
      wav2Encode(w, starts[c] + j, width, lanes, lines, words[c], maxValue);
    }
  });
  const coded = huffman(w);
  const out = new Bytes();
  out.u8(minNonZero, minNonZero >> 8, maxNonZero, maxNonZero >> 8);
  if (minNonZero <= maxNonZero) {
    out.all(bitmap.subarray(minNonZero, maxNonZero + 1));
  }
  out.i32(coded.length);
  out.all(coded);
  return out.bytes();
}

// ---- PXR24 ----------------------------------------------------------------

/** floatToFloat24: a float's top 24 bits, rounded. */
function float24(bits: number): number {
  const s = bits & 0x80000000;
  const e = bits & 0x7f800000;
  const m = bits & 0x007fffff;
  let i: number;
  if (e === 0x7f800000) {
    if (m) {
      const mm = m >>> 8;
      i = (e >>> 8) | mm | (mm === 0 ? 1 : 0);
    } else i = e >>> 8;
  } else {
    i = ((e | m) + (m & 0x80)) >>> 8;
    if (i >= 0x7f8000) i = (e | m) >>> 8;
  }
  return ((s >>> 8) | i) >>> 0;
}

function pxr24(raw: Uint8Array, planes: Plane[], width: number, lines: number) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const out: number[] = [];
  let at = 0;
  for (let y = 0; y < lines; y++) {
    for (const plane of planes) {
      const bytes = [4, 2, 3][plane.type];
      const rows = Array.from(
        { length: bytes },
        () => new Array<number>(width),
      );
      let previous = 0;
      for (let x = 0; x < width; x++) {
        if (plane.type === 1) {
          const pixel = view.getUint16(at, true);
          at += 2;
          const diff = (pixel - previous) & 0xffff;
          previous = pixel;
          rows[0][x] = diff >> 8;
          rows[1][x] = diff & 255;
        } else if (plane.type === 0) {
          const pixel = view.getUint32(at, true);
          at += 4;
          const diff = (pixel - previous) >>> 0;
          previous = pixel;
          for (let b = 0; b < 4; b++)
            rows[b][x] = (diff >>> (24 - 8 * b)) & 255;
        } else {
          const pixel = float24(view.getUint32(at, true));
          at += 4;
          const diff = (pixel - previous) & 0xffffff;
          previous = pixel;
          for (let b = 0; b < 3; b++)
            rows[b][x] = (diff >>> (16 - 8 * b)) & 255;
        }
      }
      for (const row of rows) for (const v of row) out.push(v);
    }
  }
  return new Uint8Array(deflateSync(Uint8Array.from(out)));
}

/** What PXR24 keeps of a float: its top 24 bits, rounded. */
export function pxr24Float(value: number): number {
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, value);
  view.setUint32(0, float24(view.getUint32(0)) << 8);
  return view.getFloat32(0);
}

// ---- B44 ------------------------------------------------------------------

function halfValue(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exponent = (h >> 10) & 31;
  const mantissa = h & 1023;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 31) return mantissa ? Number.NaN : sign * Infinity;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

/** b44ExpLogTable's expTable (OpenEXR's convertFromLinear): a value as exp(value / 8). */
function expOf(h: number): number {
  const v = halfValue(h);
  return !Number.isFinite(v)
    ? 0
    : v >= 8 * Math.log(65504)
      ? halfOf(65504)
      : halfOf(Math.fround(Math.exp(v / 8)));
}

function shiftAndRound(x: number, shift: number) {
  const y = x << 1;
  const a = (1 << shift) - 1;
  const s = shift + 1;
  const b = (y >> s) & 1;
  return (y + a + b) >> s;
}

/** pack: 16 halves as 14 bytes, or a flat block as 3 (B44A). */
function pack(s: number[], flat: boolean, exactMax: boolean): number[] {
  const t = s.map((v) =>
    (v & 0x7c00) === 0x7c00 ? 0x8000 : v & 0x8000 ? ~v & 0xffff : v | 0x8000,
  );
  let tMax = 0;
  for (const v of t) tMax = Math.max(tMax, v);
  let shift = -1;
  const d = new Array<number>(16);
  const r = new Array<number>(15);
  let rMin: number;
  let rMax: number;
  do {
    shift++;
    for (let i = 0; i < 16; i++) d[i] = shiftAndRound(tMax - t[i], shift);
    const bias = 0x20;
    r[0] = d[0] - d[4] + bias;
    r[1] = d[4] - d[8] + bias;
    r[2] = d[8] - d[12] + bias;
    r[3] = d[0] - d[1] + bias;
    r[4] = d[4] - d[5] + bias;
    r[5] = d[8] - d[9] + bias;
    r[6] = d[12] - d[13] + bias;
    r[7] = d[1] - d[2] + bias;
    r[8] = d[5] - d[6] + bias;
    r[9] = d[9] - d[10] + bias;
    r[10] = d[13] - d[14] + bias;
    r[11] = d[2] - d[3] + bias;
    r[12] = d[6] - d[7] + bias;
    r[13] = d[10] - d[11] + bias;
    r[14] = d[14] - d[15] + bias;
    rMin = Math.min(...r);
    rMax = Math.max(...r);
  } while (rMin < 0 || rMax > 0x3f);
  if (rMin === 0x20 && rMax === 0x20 && flat) {
    return [t[0] >> 8, t[0] & 255, 0xfc];
  }
  if (exactMax) t[0] = (tMax - (d[0] << shift)) & 0xffff;
  return [
    t[0] >> 8,
    t[0],
    (shift << 2) | (r[0] >> 4),
    (r[0] << 4) | (r[1] >> 2),
    (r[1] << 6) | r[2],
    (r[3] << 2) | (r[4] >> 4),
    (r[4] << 4) | (r[5] >> 2),
    (r[5] << 6) | r[6],
    (r[7] << 2) | (r[8] >> 4),
    (r[8] << 4) | (r[9] >> 2),
    (r[9] << 6) | r[10],
    (r[11] << 2) | (r[12] >> 4),
    (r[12] << 4) | (r[13] >> 2),
    (r[13] << 6) | r[14],
  ].map((v) => v & 255);
}

function b44(
  raw: Uint8Array,
  planes: Plane[],
  width: number,
  lines: number,
  flat: boolean,
) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const out = new Bytes();
  // Each channel's samples, its lines one after another.
  const lineBytes = planes.reduce((s, p) => s + SIZES[p.type] * width, 0);
  let offset = 0;
  for (const plane of planes) {
    const size = SIZES[plane.type];
    if (plane.type !== 1) {
      for (let y = 0; y < lines; y++) {
        out.all(
          raw.subarray(
            y * lineBytes + offset,
            y * lineBytes + offset + size * width,
          ),
        );
      }
      offset += size * width;
      continue;
    }
    const at = (x: number, y: number) =>
      view.getUint16(y * lineBytes + offset + x * 2, true);
    for (let y = 0; y < lines; y += 4) {
      for (let x = 0; x < width; x += 4) {
        const s: number[] = [];
        for (let j = 0; j < 4; j++) {
          for (let i = 0; i < 4; i++) {
            s.push(at(Math.min(x + i, width - 1), Math.min(y + j, lines - 1)));
          }
        }
        const kept = plane.linear ? s.map(expOf) : s;
        out.all(pack(kept, flat, !plane.linear));
      }
    }
    offset += size * width;
  }
  return out.bytes();
}

// ---- DWAA, DWAB -----------------------------------------------------------

/**
 * How a DWA block is made: its version (0 and 1 go by the legacy names'
 * rules, 2 lists its own), the AC's coding, and the quantizer's base error
 * (OpenEXR's dwaCompressionLevel, 45 by default).
 */
export type DwaOptions = {
  version?: 0 | 1 | 2;
  ac?: 'huffman' | 'deflate';
  level?: number;
};

const DCT = 1;
const RLE_SCHEME = 2;

type DwaRule = {
  suffix: string;
  scheme: number;
  types: number[];
  csc: number;
  anyCase: boolean;
};

const dwaRule = (
  suffix: string,
  scheme: number,
  csc: number,
  anyCase: boolean,
): DwaRule => ({
  suffix,
  scheme,
  types: scheme === DCT ? [1, 2] : [0, 1, 2],
  csc,
  anyCase,
});

/** OpenEXR's sDefaultChannelRules (version 2). */
const DWA_RULES: DwaRule[] = [
  dwaRule('R', DCT, 0, false),
  dwaRule('G', DCT, 1, false),
  dwaRule('B', DCT, 2, false),
  dwaRule('Y', DCT, -1, false),
  dwaRule('BY', DCT, -1, false),
  dwaRule('RY', DCT, -1, false),
  dwaRule('A', RLE_SCHEME, -1, false),
];

/** OpenEXR's sLegacyChannelRules (versions 0 and 1). */
const DWA_LEGACY: DwaRule[] = [
  ...['r', 'red'].map((name) => dwaRule(name, DCT, 0, true)),
  ...['g', 'grn', 'green'].map((name) => dwaRule(name, DCT, 1, true)),
  ...['b', 'blu', 'blue'].map((name) => dwaRule(name, DCT, 2, true)),
  ...['y', 'by', 'ry'].map((name) => dwaRule(name, DCT, -1, true)),
  dwaRule('a', RLE_SCHEME, -1, true),
];

const suffixOf = (name: string) => name.slice(name.lastIndexOf('.') + 1);
const prefixOf = (name: string) => name.slice(0, name.lastIndexOf('.') + 1);
const fits = (rule: DwaRule, name: string, type: number) =>
  rule.types.includes(type) &&
  (rule.anyCase
    ? rule.suffix.toLowerCase() === suffixOf(name).toLowerCase()
    : rule.suffix === suffixOf(name));

/** A half's value. */
export function halfValueOf(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exponent = (h >> 10) & 31;
  const mantissa = h & 1023;
  if (exponent === 31) {
    return mantissa ? Number.NaN : sign * Number.POSITIVE_INFINITY;
  }
  return exponent === 0
    ? sign * mantissa * 2 ** -24
    : sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

/**
 * OpenEXR's dwaCompressorToNonlinear: |x|^(1/2.2) up to 1, else
 * ln|x| / 2.2 + 1, the sign kept; infinities and NaN to 0.
 */
function toNonlinear(h: number): number {
  if ((h & 0x7c00) === 0x7c00) return 0;
  const value = halfValueOf(h);
  const size = Math.abs(value);
  const out = size <= 1 ? size ** (1 / 2.2) : Math.log(size) / 2.2 + 1;
  return halfOf(value < 0 ? -out : out);
}

/** Where each zig-zag place takes its coefficient from, row by row (OpenEXR's toZigZag). */
const TO_ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40,
  48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29,
  22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54,
  47, 55, 62, 63,
];

/** JPEG's quantization tables over their least, as DWA scales its base error by them. */
const QUANT_Y = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16,
  24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109,
  103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
].map((v) => v / 10);
const QUANT_CBCR = [
  17,
  18,
  24,
  47,
  99,
  99,
  99,
  99,
  18,
  21,
  26,
  66,
  99,
  99,
  99,
  99,
  24,
  26,
  56,
  99,
  99,
  99,
  99,
  99,
  47,
  66,
  99,
  99,
  99,
  99,
  99,
  99,
  ...new Array<number>(32).fill(99),
].map((v) => v / 17);

/** The 8 × 8 DCT (orthonormal, halved, as DWA's inverse undoes it), rows then columns. */
function forwardDct(block: number[]): number[] {
  const out = block.slice();
  const pass = (at: number, step: number) => {
    const x = Array.from({ length: 8 }, (_, n) => out[at + n * step]);
    for (let k = 0; k < 8; k++) {
      let sum = 0;
      for (let n = 0; n < 8; n++) {
        sum += x[n] * Math.cos(((2 * n + 1) * k * Math.PI) / 16);
      }
      out[at + k * step] = (k === 0 ? Math.SQRT1_2 : 1) * 0.5 * sum;
    }
  };
  for (let row = 0; row < 8; row++) pass(row * 8, 1);
  for (let column = 0; column < 8; column++) pass(column, 8);
  return out;
}

/** Quantized as DWA allows: a coefficient within its error of 0 is 0, else its half. */
const quantize = (value: number, error: number) =>
  Math.abs(value) < error ? 0 : halfOf(value);

/** A square's AC (zig-zag places 1–63) run-length coded: 0xff00 ends it, 0xffNN skips NN zeros. */
function rleAc(zig: number[], out: number[]) {
  let place = 1;
  while (place < 64) {
    if (zig[place] !== 0) {
      out.push(zig[place++]);
      continue;
    }
    let run = 1;
    while (place + run < 64 && zig[place + run] === 0) run++;
    if (run === 1) out.push(0);
    else if (place + run === 64) out.push(0xff00);
    else out.push(0xff00 | run);
    place += run;
  }
}

/** Little-endian words' bytes. */
const wordBytes = (words: number[]) =>
  Uint8Array.from(words.flatMap((w) => [w & 255, w >> 8]));

/** DwaCompressor's block: its sizes, its rules (version 2), then the unknown, AC, DC and RLE data. */
function dwa(
  raw: Uint8Array,
  planes: Plane[],
  width: number,
  lines: number,
  options: DwaOptions,
): Uint8Array {
  const { version = 2, ac: acCoding = 'huffman', level = 45 } = options;
  const rules = version >= 2 ? DWA_RULES : DWA_LEGACY;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const lineBytes = planes.reduce((s, p) => s + SIZES[p.type] * width, 0);
  const offsets: number[] = [];
  let offset = 0;
  for (const plane of planes) {
    offsets.push(offset);
    offset += SIZES[plane.type] * width;
  }
  // Each channel's scheme (the last rule that fits), and the layers of R, G and B.
  const schemes = planes.map(() => 0);
  const layers = new Map<string, number[]>();
  planes.forEach((plane, c) => {
    const prefix = prefixOf(plane.name);
    const layer = layers.get(prefix) ?? [-1, -1, -1];
    layers.set(prefix, layer);
    for (const rule of rules) {
      if (!fits(rule, plane.name, plane.type)) continue;
      schemes[c] = rule.scheme;
      if (rule.csc >= 0) layer[rule.csc] = c;
    }
  });
  const sets = [...layers.values()].filter((l) => l.every((c) => c >= 0));
  const inSet = new Set(sets.flat());

  /** A lossy channel's sample at (x, y), as the half DWA codes. */
  const halfAt = (c: number, x: number, y: number) => {
    const at = y * lineBytes + offsets[c] + x * SIZES[planes[c].type];
    if (planes[c].type === 1) return view.getUint16(at, true);
    const value = view.getFloat32(at, true);
    return halfOf(Math.max(-65504, Math.min(65504, value)));
  };
  const ac: number[] = [];
  const dc: number[] = [];
  const base = level / 100000;
  const across = Math.ceil(width / 8);
  const down = Math.ceil(lines / 8);
  /** The squares of one channel, or a layer's three as Y'CbCr. */
  const encode = (group: number[], curve: boolean) => {
    const dcs = group.map(() => [] as number[]);
    for (let by = 0; by < down; by++) {
      for (let bx = 0; bx < across; bx++) {
        const squares = group.map((c) => {
          const square: number[] = [];
          for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
              // Past the edge, mirrored back in.
              let vx = bx * 8 + x;
              let vy = by * 8 + y;
              if (vx >= width) vx = width - (vx - (width - 1));
              if (vy >= lines) vy = lines - (vy - (lines - 1));
              if (vx < 0) vx = width - 1;
              if (vy < 0) vy = lines - 1;
              const h = halfAt(c, vx, vy);
              square.push(halfValueOf(curve ? toNonlinear(h) : h));
            }
          }
          return square;
        });
        if (group.length === 3) {
          const [r, g, b] = squares;
          for (let i = 0; i < 64; i++) {
            const [red, green, blue] = [r[i], g[i], b[i]];
            r[i] = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
            g[i] = -0.1146 * red - 0.3854 * green + 0.5 * blue;
            b[i] = 0.5 * red - 0.4542 * green - 0.0458 * blue;
          }
        }
        squares.forEach((square, k) => {
          const table = k === 0 ? QUANT_Y : QUANT_CBCR;
          const coefficients = forwardDct(square).map((v, i) =>
            quantize(v, base * table[i]),
          );
          const zig = TO_ZIGZAG.map((from) => coefficients[from]);
          dcs[k].push(zig[0]);
          rleAc(zig, ac);
        });
      }
    }
    for (const each of dcs) dc.push(...each);
  };
  for (const set of sets) encode(set, true);
  planes.forEach((plane, c) => {
    if (!inSet.has(c) && schemes[c] === DCT) encode([c], !plane.linear);
  });

  // The parts kept whole: zipped as they are, or run-length coded a byte plane at a time.
  const unknown: number[] = [];
  const rlePlanes: number[] = [];
  planes.forEach((plane, c) => {
    const size = SIZES[plane.type];
    if (schemes[c] === RLE_SCHEME) {
      for (let b = 0; b < size; b++) {
        for (let y = 0; y < lines; y++) {
          for (let x = 0; x < width; x++) {
            rlePlanes.push(raw[y * lineBytes + offsets[c] + x * size + b]);
          }
        }
      }
    } else if (schemes[c] === 0) {
      for (let y = 0; y < lines; y++) {
        const at = y * lineBytes + offsets[c];
        unknown.push(...raw.subarray(at, at + size * width));
      }
    }
  });
  const zipped = (bytes: Uint8Array) =>
    bytes.length ? new Uint8Array(deflateSync(bytes)) : new Uint8Array(0);
  const unknownPacked = zipped(Uint8Array.from(unknown));
  const acPacked = !ac.length
    ? new Uint8Array(0)
    : acCoding === 'huffman'
      ? huffman(Uint16Array.from(ac))
      : zipped(wordBytes(ac));
  const dcPacked = zipped(split(wordBytes(dc)));
  const rleUnpacked = rlePlanes.length
    ? rle(Uint8Array.from(rlePlanes))
    : new Uint8Array(0);
  const rlePacked = zipped(rleUnpacked);

  const out = new Bytes();
  for (const size of [
    version,
    unknown.length,
    unknownPacked.length,
    acPacked.length,
    dcPacked.length,
    rlePacked.length,
    rleUnpacked.length,
    rlePlanes.length,
    ac.length,
    dc.length,
    acCoding === 'huffman' ? 0 : 1,
  ]) {
    out.u64(size);
  }
  if (version >= 2) {
    // The rules some channel fits, in their order, a pixel type each.
    const written = new Bytes();
    for (const rule of DWA_RULES) {
      for (const type of rule.types) {
        const one = { ...rule, types: [type] };
        if (!planes.some((p) => fits(one, p.name, p.type))) continue;
        written.text(rule.suffix);
        written.u8(
          ((rule.csc + 1) << 4) | (rule.scheme << 2) | (rule.anyCase ? 1 : 0),
          type,
        );
      }
    }
    const size = written.parts.length + 2;
    out.u8(size & 255, size >> 8);
    out.all(written.parts);
  }
  out.all(unknownPacked);
  out.all(acPacked);
  out.all(dcPacked);
  out.all(rlePacked);
  return out.bytes();
}

// ---- Files ----------------------------------------------------------------

/** A block compressed, or kept as it is when that is no smaller (as OpenEXR does). */
function packed(
  compression: number,
  planes: Plane[],
  x0: number,
  y0: number,
  width: number,
  lines: number,
  dwaOptions: DwaOptions = {},
): Uint8Array {
  const raw = rawBlock(planes, x0, y0, width, lines);
  const made =
    compression === DWAA || compression === DWAB
      ? dwa(raw, planes, width, lines, dwaOptions)
      : compression === NONE
        ? raw
        : compression === RLE
          ? rle(split(raw))
          : compression === ZIPS || compression === ZIP
            ? new Uint8Array(deflateSync(split(raw)))
            : compression === PIZ
              ? piz(raw, planes, width, lines)
              : compression === PXR24
                ? pxr24(raw, planes, width, lines)
                : b44(raw, planes, width, lines, compression === B44A);
  return made.length < raw.length ? made : raw;
}

export type PartOptions = {
  planes: Plane[];
  width: number;
  height: number;
  compression: number;
  /** Tiles of this size; with `mipmap`, the smaller levels after the full one. */
  tiles?: { width: number; height: number; mipmap?: boolean };
  name?: string;
  /** For a part of a multi-part file: scanlineimage, tiledimage, deepscanline … */
  type?: string;
  origin?: [number, number];
  /** How DWAA and DWAB blocks are made. */
  dwa?: DwaOptions;
};

type Made = { header: Uint8Array; chunks: Uint8Array[] };

/** A part's header and its blocks (each with its own head: line, or tile and level). */
function part(options: PartOptions, multi: boolean): Made {
  const { width, height, compression, tiles } = options;
  const [x0, y0] = options.origin ?? [0, 0];
  const planes = [...options.planes].sort((a, b) => (a.name < b.name ? -1 : 1));
  const header = new Bytes();
  header.attribute('channels', 'chlist', (v) => {
    for (const plane of planes) {
      v.text(plane.name);
      v.i32(plane.type);
      v.u8(plane.linear ? 1 : 0, 0, 0, 0);
      v.i32(1);
      v.i32(1);
    }
    v.u8(0);
  });
  header.attribute('compression', 'compression', (v) => v.u8(compression));
  for (const name of ['dataWindow', 'displayWindow']) {
    header.attribute(name, 'box2i', (v) => {
      v.i32(x0);
      v.i32(y0);
      v.i32(x0 + width - 1);
      v.i32(y0 + height - 1);
    });
  }
  header.attribute('lineOrder', 'lineOrder', (v) => v.u8(0));
  // What every OpenEXR header has, readers that check say.
  header.attribute('pixelAspectRatio', 'float', (v) => v.f32(1));
  header.attribute('screenWindowCenter', 'v2f', (v) => {
    v.f32(0);
    v.f32(0);
  });
  header.attribute('screenWindowWidth', 'float', (v) => v.f32(1));
  if (tiles) {
    header.attribute('tiles', 'tiledesc', (v) => {
      v.i32(tiles.width);
      v.i32(tiles.height);
      v.u8(tiles.mipmap ? 1 : 0);
    });
  }
  const chunks: Uint8Array[] = [];
  if (tiles) {
    const levels = tiles.mipmap
      ? Math.floor(Math.log2(Math.max(width, height))) + 1
      : 1;
    for (let level = 0; level < levels; level++) {
      const w = Math.max(1, Math.floor(width / 2 ** level));
      const h = Math.max(1, Math.floor(height / 2 ** level));
      // A smaller level holds other values: reading it would show.
      const at = level
        ? planes.map((p) => ({ ...p, value: () => (p.type === 0 ? 9 : 99) }))
        : planes;
      for (let ty = 0; ty < Math.ceil(h / tiles.height); ty++) {
        for (let tx = 0; tx < Math.ceil(w / tiles.width); tx++) {
          const bw = Math.min(tiles.width, w - tx * tiles.width);
          const bh = Math.min(tiles.height, h - ty * tiles.height);
          const data = packed(
            compression,
            at,
            tx * tiles.width,
            ty * tiles.height,
            bw,
            bh,
            options.dwa,
          );
          const head = new Bytes();
          head.i32(tx);
          head.i32(ty);
          head.i32(level);
          head.i32(level);
          head.i32(data.length);
          head.all(data);
          chunks.push(head.bytes());
        }
      }
    }
  } else {
    const lines = LINES[compression];
    for (let top = 0; top < height; top += lines) {
      const data = packed(
        compression,
        planes,
        0,
        top,
        width,
        Math.min(lines, height - top),
        options.dwa,
      );
      const head = new Bytes();
      head.i32(y0 + top);
      head.i32(data.length);
      head.all(data);
      chunks.push(head.bytes());
    }
  }
  if (multi) {
    header.attribute('name', 'string', (v) => {
      for (const c of options.name ?? 'part') v.u8(c.charCodeAt(0));
    });
    header.attribute('type', 'string', (v) => {
      const type = options.type ?? (tiles ? 'tiledimage' : 'scanlineimage');
      for (const c of type) v.u8(c.charCodeAt(0));
    });
    header.attribute('chunkCount', 'int', (v) => v.i32(chunks.length));
  }
  header.u8(0);
  return { header: header.bytes(), chunks };
}

/** Puts headers, offset tables and blocks together. */
function assemble(flags: number, made: Made[], multi: boolean): Uint8Array {
  const head = new Bytes();
  head.u8(0x76, 0x2f, 0x31, 0x01);
  head.i32(flags);
  for (const m of made) head.all(m.header);
  if (multi) head.u8(0);
  const tables = made.reduce((n, m) => n + m.chunks.length * 8, 0);
  let at = head.parts.length + tables;
  const table = new Bytes();
  const blocks = new Bytes();
  made.forEach((m, index) => {
    for (const chunk of m.chunks) {
      table.u64(at);
      if (multi) blocks.i32(index);
      blocks.all(chunk);
      at += (multi ? 4 : 0) + chunk.length;
    }
  });
  const out = new Bytes();
  out.all(head.parts);
  out.all(table.parts);
  out.all(blocks.parts);
  return out.bytes();
}

/** A one-part file, scan lines or tiles. */
export function exrPart(options: PartOptions): Uint8Array {
  return assemble(options.tiles ? 0x202 : 2, [part(options, false)], false);
}

/** A file of several parts. */
export function exrParts(parts: PartOptions[]): Uint8Array {
  return assemble(
    0x1002,
    parts.map((options) => part(options, true)),
    true,
  );
}
