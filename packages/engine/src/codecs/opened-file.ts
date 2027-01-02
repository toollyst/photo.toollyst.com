import { toWorkingSpace } from '../color/working-space';
import { type DicomDecoders, decodeDicom, isDicom } from './dicom-read';
import { decodeExr } from './exr-read';
import type { FloatPicture } from './float-picture';
import { bytesOfFloats } from './float-rows';
import { heifInfoOf } from './heif-file';
import { type HeifDecode, heifPicture } from './heif-picture';
import { decodeJp2, isJp2 } from './jp2-file';
import { decodePngFloat } from './png-float';
import { readPsdBytes, readPsdComposite } from './psd-float';
import { decodeTga, isTga } from './tga-read';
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
 * a Photoshop file's own picture (8, 16 and 32 bits), Targa, DICOM, and by
 * decoders the caller gives (`PictureDecoders`) JPEG XL, JPEG 2000 and a
 * HEIF file (HEIC, AVIF) of more than 8 bits. Its colors are
 * brought from the file's profile (or primaries) into the working space,
 * extended sRGB. Until the 32-bit engine replaces the 8-bit one (P7) the
 * engine takes it as bytes, rounded and cut to 0–1; the bits a sample the
 * file had go with it, so the photo keeps them. Pure but for the inflate
 * and the decoders, which the caller gives (the file workers,
 * `render/heif-decode.ts` and `render/picture-decoders.ts`, in the render
 * worker).
 */

/** The kinds of file read here, by their first bytes. */
export type OpenedKind =
  | 'tiff'
  | 'exr'
  | 'psd'
  | 'heif'
  | 'jxl'
  | 'jp2'
  | 'dicom'
  | 'tga';

/** What decodes the files this can't by itself. */
export type PictureDecoders = DicomDecoders & {
  heif: HeifDecode;
  /** A JPEG XL's picture as a PNG at its own depth, and its ICC profile where that isn't in it. */
  jxl: (bytes: Uint8Array) => Promise<{ png: Uint8Array; icc?: Uint8Array }>;
};

/** How much of a file's start says what kind it is. */
export const OPENED_HEAD = 160;

/** A JPEG XL: a bare codestream, or one in boxes. */
const JXL = [0, 0, 0, 12, 0x4a, 0x58, 0x4c, 0x20];

/**
 * The kind of file `bytes` start, or null for one the platform decodes. A
 * HEIF file (`bytes` whole, for its boxes) is one only at more than 8 bits.
 */
export function openedKindOf(bytes: Uint8Array): OpenedKind | null {
  // Before the rest: one may start as a TIFF too, for readers of those.
  if (isDicom(bytes)) return 'dicom';
  const [a, b, c, d] = bytes;
  if (a === 0x49 && b === 0x49 && c === 42 && d === 0) return 'tiff';
  if (a === 0x4d && b === 0x4d && c === 0 && d === 42) return 'tiff';
  if (a === 0x76 && b === 0x2f && c === 0x31 && d === 0x01) return 'exr';
  if (a === 0x38 && b === 0x42 && c === 0x50 && d === 0x53) return 'psd';
  if (a === 0xff && b === 0x0a) return 'jxl';
  if (JXL.every((each, at) => bytes[at] === each)) return 'jxl';
  if (isJp2(bytes)) return 'jp2';
  if ((heifInfoOf(bytes)?.bits ?? 0) > 8) return 'heif';
  // Last: only what its header adds up to says it is one.
  if (isTga(bytes)) return 'tga';
  return null;
}

/** A decoder the caller gave; one that didn't says so once it is asked. */
const given = <Args extends unknown[], Made>(
  decode: ((...args: Args) => Promise<Made>) | undefined,
) =>
  decode ??
  (async (): Promise<Made> => {
    throw new Error('No decoder for this file here.');
  });

/** Deflate with no zlib round it, as DICOM packs a file. */
const inflateRaw = async (bytes: Uint8Array) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw')),
    ).arrayBuffer(),
  );

/** The file's picture at its own precision, as the file holds its colors. */
export async function decodeOpened(
  bytes: Uint8Array,
  inflate: Inflate,
  decoders?: Partial<PictureDecoders>,
): Promise<FloatPicture> {
  const kind = openedKindOf(bytes);
  if (kind === 'heif') {
    const info = heifInfoOf(bytes);
    if (!info) throw new Error('This HEIF file can’t be read.');
    const heif = given(decoders?.heif);
    return heifPicture(await heif(bytes, info), info);
  }
  if (kind === 'exr') return decodeExr(bytes, inflate);
  if (kind === 'psd') return readPsdComposite(bytes);
  if (kind === 'tiff') return decodeTiffFloat(bytes, inflate);
  if (kind === 'tga') return decodeTga(bytes);
  if (kind === 'jp2') return decodeJp2(bytes, given(decoders?.jp2));
  if (kind === 'dicom') {
    return decodeDicom(bytes, inflateRaw, {
      jpeg: given(decoders?.jpeg),
      jp2: given(decoders?.jp2),
      jls: given(decoders?.jls),
    });
  }
  if (kind === 'jxl') {
    const { png, icc } = await given(decoders?.jxl)(bytes);
    const picture = await decodePngFloat(png);
    return icc && !picture.profile
      ? { ...picture, space: undefined, profile: icc }
      : picture;
  }
  throw new Error('This is not a picture file that is read here.');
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
  decoders?: Partial<PictureDecoders>,
): Promise<OpenedBytes> {
  if (openedKindOf(bytes) === 'psd') return readPsdBytes(bytes);
  try {
    return engineBytesOf(await decodeOpened(bytes, inflate, decoders));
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
