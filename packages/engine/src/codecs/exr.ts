import { type Deflate, deflate } from './deflate';
import {
  type FloatPicture,
  type FloatTransfer,
  floatSamples,
  isOpaque,
} from './float-picture';

/*
 * OpenEXR, the file Photoshop's 32 Bits/Channel and every HDR program
 * exchange: one part of scan lines, the channels R, G, B (and A when any
 * pixel is see-through) as half (16-bit) or full (32-bit) floats, not
 * compressed, ZIP (16 lines a block, zlib after OpenEXR's byte split and
 * predictor) or ZIPS (the same a line a block). `exr-read.ts` reads it. OpenEXR holds linear light with color premultiplied by alpha
 * and sRGB's (Rec. 709) primaries when it names none, so the picture's
 * extended sRGB goes in linear and premultiplied, nothing cut. The header
 * has the attributes every reader needs, and nothing else. Pure but for the
 * Deflate, the platform's CompressionStream unless the caller gives one.
 */

export type ExrOptions = {
  /** half (16-bit floats, the usual) or float (32-bit). half when not given. */
  pixelType?: 'half' | 'float';
  /** ZIP (16 lines a block), ZIPS (a line a block) or none. ZIP when not given. */
  compression?: 'zip' | 'zips' | 'none';
  /** linear light (the default, what OpenEXR means) or the samples as given. */
  transfer?: FloatTransfer;
  /**
   * The primaries the samples are in: red, green, blue and white xy, as
   * the `chromaticities` attribute says them. Rec. 709 (sRGB's) when not given.
   */
  chromaticities?: readonly (readonly [number, number])[];
};

/** Lines a ZIP block holds (OpenEXR's ZIP_COMPRESSION). */
const ZIP_LINES = 16;

const word = new Float32Array(1);
const wordBits = new Uint32Array(word.buffer);

/** A number as a half float's 16 bits, rounded to nearest even; too big is infinity. */
export function halfOf(value: number): number {
  word[0] = value;
  const x = wordBits[0];
  const sign = (x >>> 16) & 0x8000;
  const exponent = (x >>> 23) & 255;
  const mantissa = x & 0x7fffff;
  if (exponent === 255) return sign | 0x7c00 | (mantissa ? 0x200 : 0);
  const e = exponent - 112;
  if (e >= 31) return sign | 0x7c00;
  if (e <= 0) {
    // Below half's smallest normal: a subnormal, or 0.
    if (e < -10) return sign;
    const full = mantissa | 0x800000;
    const shift = 14 - e;
    const rest = full & ((1 << shift) - 1);
    const middle = 1 << (shift - 1);
    let half = full >> shift;
    if (rest > middle || (rest === middle && half & 1)) half++;
    return sign | half;
  }
  let half = (e << 10) | (mantissa >> 13);
  const rest = mantissa & 0x1fff;
  // A carry rounds into the exponent, as it should (up to infinity).
  if (rest > 0x1000 || (rest === 0x1000 && half & 1)) half++;
  return sign | half;
}

/** Every half float's value, made the first time one is read. */
let halves: Float32Array | null = null;

export function halfTable(): Float32Array {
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

/** Writes a header and its attributes, little-endian. */
class Bytes {
  private parts: number[] = [];
  get length() {
    return this.parts.length;
  }
  u8(...values: number[]) {
    this.parts.push(...values);
  }
  i32(value: number) {
    this.u8(value & 255, (value >> 8) & 255, (value >> 16) & 255, value >>> 24);
  }
  f32(value: number) {
    word[0] = value;
    this.i32(wordBits[0]);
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
    this.i32(value.length);
    this.u8(...value.parts);
  }
  bytes() {
    return Uint8Array.from(this.parts);
  }
}

/** OpenEXR's ZIP: the bytes split odd from even, each as the step from the one before (+128), then zlib by `pack`. */
async function zip(raw: Uint8Array, pack: Deflate): Promise<Uint8Array> {
  const split = new Uint8Array(raw.length);
  const half = (raw.length + 1) >> 1;
  for (let i = 0; i < raw.length; i++) {
    split[(i & 1 ? half : 0) + (i >> 1)] = raw[i];
  }
  for (let i = split.length - 1; i > 0; i--) {
    split[i] = (split[i] - split[i - 1] + 128) & 255;
  }
  return pack(split);
}

/** The float picture as an OpenEXR file, its blocks deflated by `pack`. */
export async function encodeExr(
  picture: FloatPicture,
  options: ExrOptions = {},
  pack: Deflate = deflate,
): Promise<Uint8Array> {
  const { width, height } = picture;
  const { pixelType = 'half', compression = 'zip' } = options;
  const floats = floatSamples(picture, options.transfer ?? 'linear');
  const alpha = !isOpaque(picture);
  // Channels in the order the file lists them: by name. Their offset in a pixel.
  const channels: [string, number][] = alpha
    ? [
        ['A', 3],
        ['B', 2],
        ['G', 1],
        ['R', 0],
      ]
    : [
        ['B', 2],
        ['G', 1],
        ['R', 0],
      ];
  const size = pixelType === 'half' ? 2 : 4;
  const lines = compression === 'zip' ? ZIP_LINES : 1;
  const code = { none: 0, zips: 2, zip: 3 }[compression];

  const header = new Bytes();
  header.u8(0x76, 0x2f, 0x31, 0x01); // 20000630
  header.u8(2, 0, 0, 0); // version 2, one part of scan lines
  header.attribute('channels', 'chlist', (v) => {
    for (const [name] of channels) {
      v.text(name);
      v.i32(pixelType === 'half' ? 1 : 2);
      v.u8(0, 0, 0, 0); // pLinear, reserved
      v.i32(1);
      v.i32(1);
    }
    v.u8(0);
  });
  header.attribute('compression', 'compression', (v) => v.u8(code));
  for (const name of ['dataWindow', 'displayWindow']) {
    header.attribute(name, 'box2i', (v) => {
      v.i32(0);
      v.i32(0);
      v.i32(width - 1);
      v.i32(height - 1);
    });
  }
  header.attribute('lineOrder', 'lineOrder', (v) => v.u8(0)); // increasing y
  header.attribute('pixelAspectRatio', 'float', (v) => v.f32(1));
  header.attribute('screenWindowCenter', 'v2f', (v) => {
    v.f32(0);
    v.f32(0);
  });
  header.attribute('screenWindowWidth', 'float', (v) => v.f32(1));
  const { chromaticities } = options;
  if (chromaticities) {
    header.attribute('chromaticities', 'chromaticities', (v) => {
      for (const [x, y] of chromaticities) {
        v.f32(x);
        v.f32(y);
      }
    });
  }
  header.u8(0);
  const head = header.bytes();

  // Each block: its lines, each line a channel after another.
  const blocks: Promise<Uint8Array>[] = [];
  const rowBytes = width * channels.length * size;
  for (let top = 0; top < height; top += lines) {
    const count = Math.min(lines, height - top);
    const raw = new Uint8Array(count * rowBytes);
    const view = new DataView(raw.buffer);
    for (let y = 0; y < count; y++) {
      const from = (top + y) * width * 4;
      channels.forEach(([, offset], k) => {
        let at = y * rowBytes + k * width * size;
        for (let x = 0; x < width; x++, at += size) {
          const p = from + x * 4;
          const a = alpha ? floats[p + 3] : 1;
          // Premultiplied: color times alpha.
          const v = offset === 3 ? a : floats[p + offset] * a;
          if (size === 2) view.setUint16(at, halfOf(v), true);
          else view.setFloat32(at, v, true);
        }
      });
    }
    blocks.push(
      compression !== 'none'
        ? zip(raw, pack).then((packed) =>
            packed.length < raw.length ? packed : raw,
          )
        : Promise.resolve(raw),
    );
  }
  const data = await Promise.all(blocks);

  const tableAt = head.length;
  let at = tableAt + data.length * 8;
  const out = new Uint8Array(
    at + data.reduce((sum, block) => sum + 8 + block.length, 0),
  );
  const view = new DataView(out.buffer);
  out.set(head);
  data.forEach((block, k) => {
    view.setBigUint64(tableAt + k * 8, BigInt(at), true);
    view.setInt32(at, k * lines, true);
    view.setInt32(at + 4, block.length, true);
    out.set(block, at + 8);
    at += 8 + block.length;
  });
  return out;
}
