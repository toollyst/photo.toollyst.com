import type { ExrBlock } from './exr-blocks';

/*
 * OpenEXR's PIZ, its usual lossless compression (ImfPizCompressor): the
 * block's 16-bit words (a float or UINT sample is two) mapped through a
 * table of the values used (a bitmap in the block), Haar wavelet
 * transformed channel by channel, then Huffman coded with a run code.
 * Undone here in that order, as OpenEXR undoes it. Pure.
 */

const BITMAP_SIZE = 8192;
const USHORT_RANGE = 65536;
const HUF_ENCSIZE = 65537;
const HUF_DECBITS = 14;
const HUF_DECSIZE = 1 << HUF_DECBITS;
const SHORT_ZEROCODE_RUN = 59;
const LONG_ZEROCODE_RUN = 63;
const SHORTEST_LONG_RUN = 2 + LONG_ZEROCODE_RUN - SHORT_ZEROCODE_RUN;

const damaged = () => new Error('This OpenEXR file’s PIZ data is damaged.');

/** Bits of `bytes` from bit `at` (the first byte's top bit first), `count` ≤ 32; past the end reads 0. */
function bitsAt(bytes: Uint8Array, at: number, count: number): number {
  let value = 0;
  let byte = at >>> 3;
  let skip = at & 7;
  let left = count;
  while (left > 0) {
    const from = byte < bytes.length ? bytes[byte] : 0;
    const take = Math.min(8 - skip, left);
    value =
      value * 2 ** take + ((from >> (8 - skip - take)) & ((1 << take) - 1));
    left -= take;
    skip = 0;
    byte++;
  }
  return value;
}

/** A code of `length` bits at bit `at`, exact for any length (up to 58). */
function codeAt(
  bytes: Uint8Array,
  at: number,
  length: number,
): number | bigint {
  if (length <= 32) return bitsAt(bytes, at, length);
  if (length <= 52) {
    return (
      bitsAt(bytes, at, length - 32) * 2 ** 32 +
      bitsAt(bytes, at + length - 32, 32)
    );
  }
  let value = BigInt(0);
  for (let done = 0; done < length; ) {
    const take = Math.min(32, length - done);
    value = (value << BigInt(take)) | BigInt(bitsAt(bytes, at + done, take));
    done += take;
  }
  return value;
}

/**
 * The code lengths the block packs (hufUnpackEncTable), read from bit 0
 * of `bytes`, for symbols `min`–`max`; and where the table ended (bits).
 */
function codeLengths(bytes: Uint8Array, min: number, max: number) {
  const lengths = new Uint8Array(HUF_ENCSIZE);
  let at = 0;
  for (let symbol = min; symbol <= max; symbol++) {
    if (at > bytes.length * 8) throw damaged();
    const length = bitsAt(bytes, at, 6);
    at += 6;
    if (length >= SHORT_ZEROCODE_RUN) {
      let zeros = length - SHORT_ZEROCODE_RUN + 2;
      if (length === LONG_ZEROCODE_RUN) {
        zeros = bitsAt(bytes, at, 8) + SHORTEST_LONG_RUN;
        at += 8;
      }
      if (symbol + zeros > max + 1) throw damaged();
      symbol += zeros - 1;
      continue;
    }
    lengths[symbol] = length;
  }
  return { lengths, bits: at };
}

/**
 * Each symbol's canonical code (hufCanonicalCodeTable), for its length:
 * a number, or past 52 bits (which no real file reaches) a bigint.
 */
function canonicalCodes(
  lengths: Uint8Array,
  min: number,
  max: number,
): (number | bigint)[] {
  const count = new Array<bigint>(59).fill(BigInt(0));
  for (let symbol = min; symbol <= max; symbol++) count[lengths[symbol]]++;
  let code = BigInt(0);
  for (let length = 58; length > 0; length--) {
    const next = (code + count[length]) >> BigInt(1);
    count[length] = code;
    code = next;
  }
  const codes: (number | bigint)[] = [];
  for (let symbol = min; symbol <= max; symbol++) {
    const length = lengths[symbol];
    if (!length) continue;
    const own = count[length]++;
    codes[symbol] = length <= 52 ? Number(own) : own;
  }
  return codes;
}

/**
 * The block's Huffman coded words (hufUncompress, PIZ's and DWA's AC):
 * as many as `out` holds. Short codes are read through a table of the next 14 bits; longer
 * ones by comparing the codes that start so.
 */
export function huffmanDecode(data: Uint8Array, out: Uint16Array) {
  if (!data.length) {
    if (out.length) throw damaged();
    return;
  }
  if (data.length < 20) throw damaged();
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const min = view.getUint32(0, true);
  const max = view.getUint32(4, true);
  const totalBits = view.getUint32(12, true);
  if (min >= HUF_ENCSIZE || max >= HUF_ENCSIZE || min > max) throw damaged();
  const table = data.subarray(20);
  const { lengths, bits } = codeLengths(table, min, max);
  const stream = table.subarray(Math.ceil(bits / 8));
  if (Math.ceil(totalBits / 8) > stream.length) throw damaged();
  const codes = canonicalCodes(lengths, min, max);
  // A short code fills every entry its bits start; a long one is listed
  // under its first 14 bits.
  const shortLength = new Uint8Array(HUF_DECSIZE);
  const shortSymbol = new Uint32Array(HUF_DECSIZE);
  const long = new Map<number, number[]>();
  for (let symbol = min; symbol <= max; symbol++) {
    const length = lengths[symbol];
    if (!length) continue;
    const code = codes[symbol];
    const big = typeof code === 'bigint';
    if (big ? code >> BigInt(length) : code >= 2 ** length) throw damaged();
    if (length > HUF_DECBITS) {
      const start = big
        ? Number(code >> BigInt(length - HUF_DECBITS))
        : Math.floor(code / 2 ** (length - HUF_DECBITS));
      if (shortLength[start]) throw damaged();
      const listed = long.get(start);
      if (listed) listed.push(symbol);
      else long.set(start, [symbol]);
      continue;
    }
    const first = Number(code) << (HUF_DECBITS - length);
    for (let k = 0; k < 1 << (HUF_DECBITS - length); k++) {
      if (shortLength[first + k] || long.has(first + k)) throw damaged();
      shortLength[first + k] = length;
      shortSymbol[first + k] = symbol;
    }
  }
  // The largest symbol is the run code: the word before, 8 bits' times more.
  const run = max;
  // Bits read ahead (`have` of them, the last in `acc`'s low bits, at
  // most 32), and how many of the stream are used up (`at`).
  let acc = 0;
  let have = 0;
  let byte = 0;
  let at = 0;
  let o = 0;
  const size = stream.length;
  while (at < totalBits) {
    while (have <= 24) {
      acc = ((acc << 8) | (byte < size ? stream[byte] : 0)) >>> 0;
      byte++;
      have += 8;
    }
    const next = (acc >>> (have - HUF_DECBITS)) & (HUF_DECSIZE - 1);
    let symbol: number;
    const length = shortLength[next];
    if (length) {
      symbol = shortSymbol[next];
      have -= length;
      at += length;
    } else {
      // A long code: compared where it starts, then read on from after it.
      const listed = long.get(next);
      const found = listed?.find((each) => {
        const l = lengths[each];
        return at + l <= totalBits && codeAt(stream, at, l) === codes[each];
      });
      if (found === undefined) throw damaged();
      symbol = found;
      at += lengths[found];
      byte = at >>> 3;
      have = 8 - (at & 7);
      acc = byte < size ? stream[byte] : 0;
      byte++;
    }
    if (at > totalBits) throw damaged();
    if (symbol !== run) {
      if (o >= out.length) throw damaged();
      out[o++] = symbol;
      continue;
    }
    if (at + 8 > totalBits || o === 0) throw damaged();
    if (have < 8) {
      acc = ((acc << 8) | (byte < size ? stream[byte] : 0)) >>> 0;
      byte++;
      have += 8;
    }
    have -= 8;
    at += 8;
    const times = (acc >>> have) & 255;
    if (o + times > out.length) throw damaged();
    out.fill(out[o - 1], o, o + times);
    o += times;
  }
  if (o !== out.length) throw damaged();
}

/** What a step of the wavelet undone gives: its two values. */
let decodedA = 0;
let decodedB = 0;

/** wdec14: a pair the wavelet made of values under 2¹⁴, back. */
function wdec14(l: number, h: number) {
  const hi = (h << 16) >> 16;
  const ai = ((l << 16) >> 16) + (hi & 1) + (hi >> 1);
  decodedA = ai & 0xffff;
  decodedB = (ai - hi) & 0xffff;
}

/** wdec16: the same for values up to 2¹⁶. */
function wdec16(l: number, h: number) {
  const b = (l - (h >> 1)) & 0xffff;
  decodedA = (h + b - 0x8000) & 0xffff;
  decodedB = b;
}

/**
 * The 2D Haar wavelet undone (wav2Decode) on `nx` × `ny` words of `w`
 * from `start`, `ox` apart in a line and `oy` between lines; `max` is the
 * largest value it held.
 */
function wav2Decode(
  w: Uint16Array,
  start: number,
  nx: number,
  ox: number,
  ny: number,
  oy: number,
  max: number,
) {
  const dec = max < 1 << 14 ? wdec14 : wdec16;
  const n = Math.min(nx, ny);
  let p = 1;
  while (p <= n) p <<= 1;
  p >>= 1;
  let p2 = p;
  p >>= 1;
  while (p >= 1) {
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
        dec(w[px], w[p10]);
        const i00 = decodedA;
        const i10 = decodedB;
        dec(w[p01], w[p11]);
        const i01 = decodedA;
        const i11 = decodedB;
        dec(i00, i01);
        w[px] = decodedA;
        w[p01] = decodedB;
        dec(i10, i11);
        w[p10] = decodedA;
        w[p11] = decodedB;
      }
      // An odd column left.
      if (nx & p) {
        const p10 = px + oy1;
        dec(w[px], w[p10]);
        w[px] = decodedA;
        w[p10] = decodedB;
      }
    }
    // An odd line left.
    if (ny & p) {
      let px = py;
      const ex = py + ox * (nx - p2);
      for (; px <= ex; px += ox2) {
        const p01 = px + ox1;
        dec(w[px], w[p01]);
        w[px] = decodedA;
        w[p01] = decodedB;
      }
    }
    p2 = p;
    p >>= 1;
  }
}

/** A PIZ block's bytes, as OpenEXR lays a block out uncompressed. */
export function pizDecode(packed: Uint8Array, block: ExrBlock): Uint8Array {
  const { width, lines, channels } = block;
  // Each channel's words, one channel after another.
  const words = channels.map((channel) => (width * channel.size) / 2);
  const total = words.reduce((sum, n) => sum + n * lines, 0);
  const view = new DataView(packed.buffer, packed.byteOffset, packed.length);
  if (packed.length < 4) throw damaged();
  const minNonZero = view.getUint16(0, true);
  const maxNonZero = view.getUint16(2, true);
  if (maxNonZero >= BITMAP_SIZE) throw damaged();
  const bitmap = new Uint8Array(BITMAP_SIZE);
  let at = 4;
  if (minNonZero <= maxNonZero) {
    const count = maxNonZero - minNonZero + 1;
    if (at + count > packed.length) throw damaged();
    bitmap.set(packed.subarray(at, at + count), minNonZero);
    at += count;
  }
  // The values used, in order (reverseLutFromBitmap); 0 always is.
  const lut = new Uint16Array(USHORT_RANGE);
  let k = 0;
  for (let i = 0; i < USHORT_RANGE; i++) {
    if (i === 0 || bitmap[i >> 3] & (1 << (i & 7))) lut[k++] = i;
  }
  const maxValue = k - 1;
  if (at + 4 > packed.length) throw damaged();
  const length = view.getInt32(at, true);
  at += 4;
  if (length < 0 || at + length > packed.length) throw damaged();
  const w = new Uint16Array(total);
  huffmanDecode(packed.subarray(at, at + length), w);
  let start = 0;
  channels.forEach((channel, c) => {
    const lanes = channel.size / 2;
    for (let j = 0; j < lanes; j++) {
      wav2Decode(w, start + j, width, lanes, lines, words[c], maxValue);
    }
    start += words[c] * lines;
  });
  for (let i = 0; i < total; i++) w[i] = lut[w[i]];
  // Back to a line of each channel after another, little-endian.
  const out = new Uint8Array(total * 2);
  let o = 0;
  const from = words.map((_, c) =>
    words.slice(0, c).reduce((sum, n) => sum + n * lines, 0),
  );
  for (let y = 0; y < lines; y++) {
    channels.forEach((_, c) => {
      const base = from[c] + y * words[c];
      for (let x = 0; x < words[c]; x++, o += 2) {
        const word = w[base + x];
        out[o] = word & 255;
        out[o + 1] = word >> 8;
      }
    });
  }
  return out;
}
