import { RGB_SPACES } from '../color/profiles';
import type { FloatPicture } from './float-picture';

/*
 * JPEG 2000: a bare codestream (.j2k) or a JP2 file (.jp2, .jpx), whose
 * boxes say what its numbers are: sRGB, gray, luma and chroma, or an ICC
 * profile, and which of them is alpha. The codestream is decoded by
 * OpenJPEG (`PackedDecode`, which the caller gives). Pure.
 */

/** What a codec of packed samples gives: `channels` side by side, each `bits` deep. */
export type PackedSamples = {
  width: number;
  height: number;
  channels: number;
  bits: number;
  signed: boolean;
  /** The numbers as they are, one a sample. */
  data: ArrayLike<number>;
};

export type PackedDecode = (bytes: Uint8Array) => Promise<PackedSamples>;

const SIGNATURE = [0, 0, 0, 12, 0x6a, 0x50, 0x20, 0x20];

export const isJ2kStream = (bytes: Uint8Array) =>
  bytes[0] === 0xff &&
  bytes[1] === 0x4f &&
  bytes[2] === 0xff &&
  bytes[3] === 0x51;

export const isJp2 = (bytes: Uint8Array) =>
  isJ2kStream(bytes) || SIGNATURE.every((each, at) => bytes[at] === each);

type Told = { space: number | null; icc?: Uint8Array; alpha: number | null };

/** What the boxes of a JP2 say of its channels. */
function told(bytes: Uint8Array): Told {
  const found: Told = { space: null, alpha: null };
  if (isJ2kStream(bytes)) return found;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const walk = (from: number, to: number) => {
    for (let at = from; at + 8 <= to; ) {
      let size = view.getUint32(at);
      let body = at + 8;
      if (size === 1) {
        size = Number(view.getBigUint64(at + 8));
        body += 8;
      }
      const end = size ? Math.min(to, at + size) : to;
      if (end <= at) return;
      const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      if (type === 'jp2h') walk(body, end);
      else if (type === 'colr' && found.space === null && !found.icc) {
        const method = bytes[body];
        if (method === 1) found.space = view.getUint32(body + 3);
        else if (method === 2 || method === 3) {
          found.icc = bytes.slice(body + 3, end);
        }
      } else if (type === 'cdef') {
        for (let i = 0; i < view.getUint16(body); i++) {
          const entry = body + 2 + i * 6;
          // 1: opacity. 2, multiplied in, is as rare as it is odd here.
          if (view.getUint16(entry + 2) === 1) {
            found.alpha = view.getUint16(entry);
          }
        }
      }
      at = end;
    }
  };
  walk(0, bytes.length);
  return found;
}

/** Enumerated color spaces of a JP2 (ISO 15444-1, 15444-2). */
const SYCC = 18;
const BILEVEL = [0, 15];

export async function decodeJp2(
  bytes: Uint8Array,
  decode: PackedDecode,
): Promise<FloatPicture> {
  const { space, icc, alpha } = told(bytes);
  const { width, height, channels, bits, signed, data } = await decode(bytes);
  const top = 2 ** bits - 1;
  const add = signed ? 2 ** (bits - 1) : 0;
  const out = new Float32Array(width * height * 4);
  const isColor = channels >= 3;
  const opacity =
    alpha ?? (channels === 2 || channels === 4 ? channels - 1 : -1);
  for (let n = 0; n < width * height; n++) {
    const from = n * channels;
    const to = n * 4;
    const read = (c: number) => (data[from + c] + add) / top;
    if (isColor) {
      let [r, g, b] = [read(0), read(1), read(2)];
      if (space === SYCC) {
        const [cb, cr] = [g - 0.5, b - 0.5];
        const y = r;
        r = y + 1.402 * cr;
        g = y - 0.344136 * cb - 0.714136 * cr;
        b = y + 1.772 * cb;
      }
      out[to] = r;
      out[to + 1] = g;
      out[to + 2] = b;
    } else {
      const gray = read(0);
      out.fill(space === BILEVEL[0] ? 1 - gray : gray, to, to + 3);
    }
    out[to + 3] = opacity > 0 && opacity < channels ? read(opacity) : 1;
  }
  return {
    width,
    height,
    data: out,
    bits: bits > 8 ? 16 : 8,
    ...(icc ? { profile: icc } : { space: RGB_SPACES.srgb }),
  };
}
