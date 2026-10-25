import { type Deflate, deflate } from './deflate';
import { encodeExr } from './exr';
import type { FloatPicture } from './float-picture';
import { encodePng16 } from './png16';
import { encodeDeepTiff } from './tiff';

/*
 * A finished picture as a file deeper than 8 bits, as the output layer
 * asks (`depth`): a 16-bit PNG, a 16-bit TIFF, a 32-bit float TIFF
 * (linear light with a linear sRGB profile, as Photoshop saves a 32
 * Bits/Channel document) or an OpenEXR of half or full floats (linear
 * light, ZIP). It takes the float picture, so the GPU engine's
 * readout (`floatPictureOf`) goes straight in; until that engine replaces
 * the 8-bit one (docs/high-bit-pipeline.md, P7), the picture is the 8-bit
 * engine's bytes / 255, a valid file of those levels. `pack` deflates
 * (the render worker's file workers). Pure but for it.
 */

/** A file type and the bits a sample it holds, deeper than 8. */
export type DeepFile =
  | { type: 'image/png'; bits: 16 }
  | { type: 'image/tiff'; bits: 16 | 32 }
  | { type: 'image/x-exr'; bits: 16 | 32 };

/** The deep file `type` at `bits` is, or null when it is an 8-bit one (or none). */
export function deepFileOf(type: string, bits: number): DeepFile | null {
  if (type === 'image/png' && bits === 16) return { type, bits };
  if (
    (type === 'image/tiff' || type === 'image/x-exr') &&
    (bits === 16 || bits === 32)
  ) {
    return { type, bits };
  }
  return null;
}

/** The picture as the deep file `file` names. */
export function encodeDeepFile(
  picture: FloatPicture,
  file: DeepFile,
  pack: Deflate = deflate,
): Promise<Uint8Array> {
  if (file.type === 'image/x-exr') {
    const pixelType = file.bits === 32 ? 'float' : 'half';
    return encodeExr(picture, { pixelType }, pack);
  }
  return file.type === 'image/png'
    ? encodePng16(picture, {}, pack)
    : encodeDeepTiff(picture, { bits: file.bits }, pack);
}
