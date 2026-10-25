import {
  RGB_SPACE_XY,
  RGB_SPACES,
  type RgbSpaceId,
  SRGB_CURVE,
} from '../color/profiles';
import { extendedCurve } from '../color/working-space';
import { type Deflate, deflate } from './deflate';
import { encodeExr } from './exr';
import { type FloatPicture, linearIccOf } from './float-picture';
import { spaceProfile } from './icc-embed';
import { encodePng16 } from './png16';
import { encodeDeepTiff } from './tiff';

/*
 * A finished picture as a file deeper than 8 bits, as the output layer
 * asks (`depth`): a 16-bit PNG, a 16-bit TIFF, a 32-bit float TIFF
 * (linear light with a linear profile, as Photoshop saves a 32
 * Bits/Channel document) or an OpenEXR of half or full floats (linear
 * light, ZIP). The numbers are in `space` (sRGB, or where Convert to
 * profile put them) and the file says so: that space's profile embedded
 * at 16 bits (none for sRGB, which a file without one means), its linear
 * one at 32, the samples taken out of its own tone curve; an OpenEXR
 * names the space's primaries (`chromaticities`). It takes the float
 * picture, so the GPU engine's readout (`floatPictureOf`) goes straight
 * in; until that engine replaces the 8-bit one (docs/high-bit-pipeline.md,
 * P7), the picture is the 8-bit engine's bytes / 255, a valid file of
 * those levels. `pack` deflates (the render worker's file workers). Pure
 * but for it.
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

/** The picture's colors as linear light in `space`'s primaries: its tone curve undone, any number. */
function linearIn(picture: FloatPicture, space: RgbSpaceId): FloatPicture {
  const curve = RGB_SPACES[space].shaper?.curves[0] ?? SRGB_CURVE;
  const { decode } = extendedCurve(curve);
  const { data } = picture;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = decode(data[i]);
    out[i + 1] = decode(data[i + 1]);
    out[i + 2] = decode(data[i + 2]);
    out[i + 3] = data[i + 3];
  }
  return { width: picture.width, height: picture.height, data: out };
}

/** The picture, its numbers in `space`, as the deep file `file` names. */
export function encodeDeepFile(
  picture: FloatPicture,
  file: DeepFile,
  pack: Deflate = deflate,
  space: RgbSpaceId = 'srgb',
): Promise<Uint8Array> {
  const own = spaceProfile(space);
  if (file.type === 'image/x-exr') {
    const pixelType = file.bits === 32 ? 'float' : 'half';
    if (!own) return encodeExr(picture, { pixelType }, pack);
    return encodeExr(
      linearIn(picture, space),
      {
        pixelType,
        transfer: 'as-given',
        chromaticities: RGB_SPACE_XY[space],
      },
      pack,
    );
  }
  if (file.type === 'image/png') {
    return encodePng16(
      picture,
      own ? { icc: own.icc, iccName: own.name } : {},
      pack,
    );
  }
  if (file.bits === 16) {
    return encodeDeepTiff(picture, { bits: 16, icc: own?.icc }, pack);
  }
  // sRGB: the writer's own linear light and profile.
  if (!own) return encodeDeepTiff(picture, { bits: 32 }, pack);
  return encodeDeepTiff(
    linearIn(picture, space),
    { bits: 32, transfer: 'as-given', icc: linearIccOf(space) },
    pack,
  );
}
