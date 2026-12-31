import { pastWhite } from '../../codecs/gain-map';
import { artboardPieces, piecesOf } from '../../core/pixels/pieces';
import { reading } from '../cache';
import {
  DEFAULT_OUTPUT,
  type EncodeWork,
  encodePicture,
  UnmadeError,
} from '../encode';
import { gpuDevice } from '../gpu/device';
import { lightCounts } from '../gpu/gain-map';
import type { Picture } from '../gpu/picture';
import { thumbnailFileOf } from '../gpu/readout';
import { shownPixels } from '../pipeline';
import type { OutputReport } from '../protocol';
import {
  isHdr,
  type Node,
  type PhotoState,
  photos,
  type Settings,
  STALE,
} from '../state';
import { onDevice, pictureOf } from '../surface';
import { encodeDocumentOfPicture, type ShownPicture, type Told } from './pdf';
import { encodePiecesOfPicture } from './tiles';

/*
 * Worker only. The files a run's result downloads as: the image its output
 * layers ask for and, with it, the PDF or the pieces (artboards, or a
 * split's tiles).
 */

export async function encodeOutput(
  photo: PhotoState,
  node: Node,
  live: () => boolean,
  told?: EncodeWork,
): Promise<OutputReport> {
  const { surface, settings } = node;
  if (
    surface === photo.source &&
    !settings.output &&
    !settings.split &&
    !settings.pdf &&
    !settings.artboards?.length &&
    // An HDR photo's file isn't its SDR picture.
    !isHdr(photo)
  ) {
    return {
      blob: null,
      width: surface.width,
      height: surface.height,
      thumb: null,
      tiles: [],
    };
  }
  const device = await gpuDevice();
  onDevice(surface, device);
  const picture = pictureOf(surface);
  const light = isHdr(photo);
  const past = light && pastWhite(await lightCounts(device, picture));
  const said = past ? { light: true as const } : {};
  try {
    const report = await encodeOutputOfPicture(
      device,
      picture,
      settings,
      photo.sourceType,
      live,
      shownPicture(device),
      photo.sourceBits,
      told,
      light,
    );
    return { ...report, ...said };
  } catch (error) {
    // The photo is worked out all the same: only its file is not there.
    if (!(error instanceof UnmadeError)) throw error;
    return {
      blob: null,
      width: surface.width,
      height: surface.height,
      thumb: null,
      tiles: [],
      unmade: error.message,
      ...said,
    };
  }
}

/** `told` as a PDF's pages tell it. */
const tellingOf = ({ status, progress }: EncodeWork): Told => ({
  status: status ?? (() => {}),
  progress,
});

/** Another open photo's shown picture, read back or computed again, held while it is used. */
const shownPicture =
  (device: GPUDevice): ShownPicture =>
  async (photoId, use) => {
    const surface = await shownPixels(photoId);
    if (!surface) return null;
    onDevice(surface, device);
    const photo = photos.get(photoId);
    return reading([surface], () =>
      use(pictureOf(surface), !!photo && isHdr(photo)),
    );
  };

/**
 * `encodeOutput`'s files from the GPU engine's picture, a run's result
 * with its `settings` (the other photos a PDF names from `shown`): every
 * file read from the picture by box, as it takes it (`encodePicture`,
 * `encodeDocumentOfPicture`, `encodePiecesOfPicture`). Whether there is
 * anything to make (the source as it came) is the caller's. `picture` is
 * left to the caller.
 */
export async function encodeOutputOfPicture(
  device: GPUDevice,
  picture: Picture,
  settings: Settings,
  sourceType: string,
  live: () => boolean,
  shown: ShownPicture,
  /** The bits a sample of the file the photo came from: what Auto writes. */
  sourceBits?: number,
  /** Told how far a PDF of many pages, or an AVIF, is. */
  told?: EncodeWork,
  /** An HDR photo's (`isHdr`): its SDR picture in every file that holds no light past white. */
  light = false,
): Promise<OutputReport> {
  const output = settings.output ?? DEFAULT_OUTPUT;
  const encoded = await encodePicture(
    device,
    picture,
    output,
    sourceType,
    sourceBits,
    light,
    told,
  );
  if (!live()) throw STALE;
  const document = settings.pdf
    ? await encodeDocumentOfPicture(
        device,
        picture,
        settings.pdf,
        artboardPieces(settings.artboards ?? []),
        live,
        shown,
        told && tellingOf(told),
        light,
      )
    : undefined;
  if (!live()) throw STALE;
  const tiles = await encodePiecesOfPicture(
    device,
    picture,
    piecesOf(picture, settings),
    settings,
    sourceType,
    live,
    sourceBits,
    light,
    told,
  );
  return {
    blob: encoded.blob,
    width: encoded.width,
    height: encoded.height,
    thumb: await thumbnailFileOf(
      device,
      picture,
      encoded.blob.type === 'image/jpeg' ? output.matte : undefined,
      light,
    ),
    note: encoded.note,
    tiles,
    document,
  };
}
