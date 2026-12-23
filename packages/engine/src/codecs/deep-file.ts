import {
  RGB_SPACE_XY,
  RGB_SPACES,
  type RgbSpaceId,
  SRGB_CURVE,
} from '../color/profiles';
import { extendedCurve } from '../color/working-space';
import { type Deflater, platformDeflater } from './deflate';
import { encodeExr } from './exr';
import { type BandLimits, type FloatRows, rowsOf } from './float-bands';
import { curveInPlace, type FloatPicture, linearIccOf } from './float-picture';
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
 * names the space's primaries (`chromaticities`). It takes the picture a
 * band of rows at a time (`FloatRows`) and gives the file as a Blob of
 * parts, so its memory does not grow with the picture's (E-06). `deflater`
 * deflates (the render worker's file workers). Pure but for it.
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
function linearIn(source: FloatRows, space: RgbSpaceId): FloatRows {
  const curve = RGB_SPACES[space].shaper?.curves[0] ?? SRGB_CURVE;
  const { decode } = extendedCurve(curve);
  return {
    width: source.width,
    height: source.height,
    async rows(top, rows) {
      const floats = await source.rows(top, rows);
      curveInPlace(floats, decode);
      return floats;
    },
  };
}

/** The picture, its numbers in `space`, as the deep file `file` names; `bigTiff` when that is a BigTIFF. */
export async function encodeDeepFile(
  picture: FloatPicture | FloatRows,
  file: DeepFile,
  deflater: Deflater = platformDeflater,
  space: RgbSpaceId = 'srgb',
  limits: BandLimits = {},
): Promise<{ blob: Blob; bigTiff: boolean }> {
  const source = rowsOf(picture);
  const own = spaceProfile(space);
  const classic = (blob: Blob) => ({ blob, bigTiff: false });
  if (file.type === 'image/x-exr') {
    const pixelType = file.bits === 32 ? 'float' : 'half';
    if (!own) {
      return classic(await encodeExr(source, { pixelType }, deflater, limits));
    }
    return classic(
      await encodeExr(
        linearIn(source, space),
        {
          pixelType,
          transfer: 'as-given',
          chromaticities: RGB_SPACE_XY[space],
        },
        deflater,
        limits,
      ),
    );
  }
  if (file.type === 'image/png') {
    return classic(
      await encodePng16(
        source,
        own ? { icc: own.icc, iccName: own.name } : {},
        deflater,
        limits,
      ),
    );
  }
  if (file.bits === 16) {
    const options = { bits: 16, icc: own?.icc } as const;
    return encodeDeepTiff(source, options, deflater, limits);
  }
  // sRGB: the writer's own linear light and profile.
  if (!own) return encodeDeepTiff(source, { bits: 32 }, deflater, limits);
  return encodeDeepTiff(
    linearIn(source, space),
    { bits: 32, transfer: 'as-given', icc: linearIccOf(space) },
    deflater,
    limits,
  );
}
