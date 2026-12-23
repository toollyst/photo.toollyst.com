import { toWorkingSpace } from '../color/working-space';
import { decodeExr } from './exr-read';
import type { FloatPicture } from './float-picture';
import { bytesOfFloats } from './float-rows';
import { heifInfoOf } from './heif-file';
import { type HeifDecode, heifPicture } from './heif-picture';
import { readPsdComposite } from './psd-float';
import {
  decodeTiff,
  decodeTiffFloat,
  type Inflate,
  LowerPrecision,
} from './tiff';

/*
 * A picture file the person opens that the platform can't decode, read at
 * its own depth (docs/high-bit-pipeline.md, P2): TIFF (8, 16 and 32-bit
 * float; CMYK through its profile at 8 bits), OpenEXR (half and float)
 * a Photoshop file's own picture (8, 16 and 32 bits) and a HEIF file (HEIC,
 * AVIF) of more than 8 bits, by its codec's decoder (`HeifDecode`, which
 * the caller gives). Its colors are
 * brought from the file's profile (or primaries) into the working space,
 * extended sRGB. Until the 32-bit engine replaces the 8-bit one (P7) the
 * engine takes it as bytes, rounded and cut to 0–1; the bits a sample the
 * file had go with it, so the photo keeps them. Pure but for the inflate
 * and the HEIF decoder, which the caller gives (the file workers and
 * `render/heif-decode.ts`, in the render worker).
 */

/** The kinds of file read here, by their first bytes. */
export type OpenedKind = 'tiff' | 'exr' | 'psd' | 'heif';

/**
 * The kind of file `bytes` start, or null for one the platform decodes. A
 * HEIF file (`bytes` whole, for its boxes) is one only at more than 8 bits.
 */
export function openedKindOf(bytes: Uint8Array): OpenedKind | null {
  const [a, b, c, d] = bytes;
  // 42 a classic TIFF, 43 a BigTIFF.
  const tiff = (version: number) => version === 42 || version === 43;
  if (a === 0x49 && b === 0x49 && tiff(c) && d === 0) return 'tiff';
  if (a === 0x4d && b === 0x4d && c === 0 && tiff(d)) return 'tiff';
  if (a === 0x76 && b === 0x2f && c === 0x31 && d === 0x01) return 'exr';
  if (a === 0x38 && b === 0x42 && c === 0x50 && d === 0x53) return 'psd';
  if ((heifInfoOf(bytes)?.bits ?? 0) > 8) return 'heif';
  return null;
}

/** The file's picture at its own precision, as the file holds its colors. */
export async function decodeOpened(
  bytes: Uint8Array,
  inflate: Inflate,
  heif?: HeifDecode,
): Promise<FloatPicture> {
  const kind = openedKindOf(bytes);
  if (kind === 'heif') {
    const info = heifInfoOf(bytes);
    if (!info || !heif) throw new Error('No decoder for this HEIF file here.');
    return heifPicture(await heif(bytes, info), info);
  }
  if (kind === 'exr') return decodeExr(bytes, inflate);
  if (kind === 'psd') return readPsdComposite(bytes);
  if (kind === 'tiff') return decodeTiffFloat(bytes, inflate);
  throw new Error(
    'This file is not a TIFF, OpenEXR, Photoshop or deep HEIF file.',
  );
}

/** A picture as the 8-bit engine takes it: straight RGBA bytes, and the bits a sample its file had. */
export type OpenedBytes = {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
  bits: number;
  /** What of the file the picture leaves out, in plain words (`FloatPicture.skipped`). */
  skipped?: string[];
};

/** A float picture in the working space, as the 8-bit engine's bytes. */
export function engineBytesOf(picture: FloatPicture): OpenedBytes {
  const { width, height } = picture;
  return {
    width,
    height,
    data: bytesOfFloats(toWorkingSpace(picture).data),
    bits: picture.bits ?? 32,
    ...(picture.skipped ? { skipped: picture.skipped } : {}),
  };
}

/**
 * The file's picture as the 8-bit engine takes it. A TIFF the full
 * precision reader doesn't take (CMYK, a palette …) is read at 8 bits as
 * before, its own bits kept.
 */
export async function openedBytesOf(
  bytes: Uint8Array,
  inflate: Inflate,
  heif?: HeifDecode,
): Promise<OpenedBytes> {
  try {
    return engineBytesOf(await decodeOpened(bytes, inflate, heif));
  } catch (error) {
    if (!(error instanceof LowerPrecision)) throw error;
    const { width, height, data, bits } = await decodeTiff(bytes, inflate);
    return {
      width,
      height,
      data: data as Uint8ClampedArray<ArrayBuffer>,
      bits,
    };
  }
}
