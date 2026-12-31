import type { GainMapNumbers } from '../codecs/gain-map';
import { avifGainMap } from '../codecs/gain-map-avif';
import {
  jpegGainMap,
  jpegHead,
  jpegIcc,
  jpegOrientation,
} from '../codecs/gain-map-jpeg';
import {
  type GainPlace,
  placeOfOrientation,
  placeOfTransforms,
} from '../codecs/gain-map-place';
import { heifInfoOf } from '../codecs/heif-file';
import { type Cicp, cicpSpace } from '../color/cicp';
import type { ProfileSpec } from '../color/icc';
import { readIcc } from '../color/icc-file';
import { linearToSpace } from '../color/working-space';
import { IDENTITY, type Mat3 } from '../core/color/color-space';
import { gainedPicture } from './gpu/gain-map';
import {
  closePicture,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from './gpu/picture';
import { decodeHeifSamples } from './heif-decode';

/*
 * Worker only. A file's gain map (a JPEG's, an AVIF's), decoded as the
 * numbers it is, put on the file's front picture: the light past white
 * that the front picture alone doesn't say. The front picture is decoded
 * as any file is, its turn and its profile with it; the gain map is
 * turned with it, and no profile is put on it.
 */

export type FileGainMap = {
  numbers: GainMapNumbers;
  /** The front picture (in the working space) with the gain map on it: a new picture, `front` left to the caller. */
  on(device: GPUDevice, front: Picture): Promise<Picture>;
};

/** The space a profile's bytes say, or null. */
function spaceOfIcc(icc: Uint8Array | null | undefined): ProfileSpec | null {
  if (!icc) return null;
  try {
    return readIcc(icc);
  } catch {
    // A broken profile is left out, as viewers do.
    return null;
  }
}

/** From linear sRGB to the light the gains are of. */
const toLightOf = (space: ProfileSpec | null | undefined): Mat3 =>
  (space && linearToSpace(space)) || IDENTITY;

function found(
  numbers: GainMapNumbers,
  place: GainPlace,
  space: ProfileSpec | null | undefined,
  decoded: (device: GPUDevice) => Promise<Picture>,
): FileGainMap {
  return {
    numbers,
    async on(device, front) {
      const gain = await decoded(device);
      try {
        return gainedPicture(
          device,
          front,
          gain,
          numbers,
          place,
          toLightOf(space),
        );
      } finally {
        closePicture(device, gain);
      }
    },
  };
}

async function inJpeg(file: Blob): Promise<FileGainMap | null> {
  const map = await jpegGainMap(file);
  const start = map && (await jpegHead(file));
  if (!start) return null;
  const { gain, numbers } = map;
  const own = spaceOfIcc(jpegIcc(start.head, start.segments));
  const other = numbers.baseColors ? null : await jpegHead(gain);
  return found(
    numbers,
    placeOfOrientation(jpegOrientation(start.head, start.segments)),
    (other && spaceOfIcc(jpegIcc(other.head, other.segments))) ?? own,
    async (device) => {
      // Its numbers as they are: no profile, and never turned by itself.
      const bitmap = await createImageBitmap(gain, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
        imageOrientation: 'none',
      });
      try {
        return pictureOfBitmap(device, bitmap);
      } finally {
        bitmap.close();
      }
    },
  );
}

async function inAvif(file: Blob): Promise<FileGainMap | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const map = avifGainMap(bytes);
  const info = map && heifInfoOf(map.gain);
  const front = map && heifInfoOf(bytes);
  if (!info || !front) return null;
  const spaceOfCicp = (cicp: Cicp | null | undefined) =>
    cicp ? cicpSpace(cicp) : null;
  const own = spaceOfIcc(front.icc) ?? spaceOfCicp(front.cicp);
  return found(
    map.numbers,
    placeOfTransforms(map.transforms),
    (map.numbers.baseColors ? null : spaceOfCicp(map.colors)) ?? own,
    async (device) => {
      const { width, height, data, max } = await decodeHeifSamples(
        map.gain,
        info,
      );
      const floats = new Float32Array(data.length);
      for (let i = 0; i < floats.length; i++) floats[i] = data[i] / max;
      return pictureOfFloats(device, width, height, floats);
    },
  );
}

/** The gain map in `file`, or null: an ordinary picture (only its start read, a JPEG's), or marks that can't be read. */
export async function gainMapOf(file: Blob): Promise<FileGainMap | null> {
  const start = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (start[0] === 0xff && start[1] === 0xd8) return inJpeg(file);
  const boxes = String.fromCharCode(...start.subarray(4, 8)) === 'ftyp';
  return boxes ? inAvif(file) : null;
}
