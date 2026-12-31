import { artboardPieces, piecesOf } from '../../core/pixels/pieces';
import {
  DEFAULT_OUTPUT,
  encodeBitmap,
  encodePicture,
  thumbnailOf,
} from '../encode';
import type { Picture } from '../gpu/picture';
import { thumbnailFileOf } from '../gpu/readout';
import type { OutputReport } from '../protocol';
import { type Node, type PhotoState, type Settings, STALE } from '../state';
import {
  encodeDocument,
  encodeDocumentOfPicture,
  type ShownPicture,
} from './pdf';
import { encodePieces, encodePiecesOfPicture } from './tiles';

/*
 * Worker only. The files a run's result downloads as: the image its output
 * layers ask for and, with it, the PDF or the pieces (artboards, or a
 * split's tiles).
 */

export async function encodeOutput(
  photo: PhotoState,
  node: Node,
  live: () => boolean,
  /** Only the pieces it is cut in: the whole isn't encoded. */
  piecesOnly = false,
): Promise<OutputReport> {
  const { bitmap, settings } = node;
  if (
    bitmap === photo.source &&
    !settings.output &&
    !settings.split &&
    !settings.pdf &&
    !settings.artboards?.length
  ) {
    return {
      blob: null,
      width: bitmap.width,
      height: bitmap.height,
      thumb: null,
      tiles: [],
    };
  }
  if (piecesOnly) {
    const pieces = piecesOf(bitmap, settings);
    const { width, height } = bitmap;
    const { sourceType } = photo;
    const tiles = await encodePieces(
      bitmap,
      pieces,
      settings,
      sourceType,
      live,
    );
    if (tiles.length) return { blob: null, width, height, thumb: null, tiles };
  }
  const output = settings.output ?? DEFAULT_OUTPUT;
  const encoded = await encodeBitmap(bitmap, output, photo.sourceType);
  if (!live()) throw STALE;
  const document = settings.pdf
    ? await encodeDocument(
        bitmap,
        settings.pdf,
        artboardPieces(settings.artboards ?? []),
        live,
      )
    : undefined;
  if (!live()) throw STALE;
  const tiles = await encodePieces(
    bitmap,
    piecesOf(bitmap, settings),
    settings,
    photo.sourceType,
    live,
  );
  return {
    blob: encoded.blob,
    width: encoded.width,
    height: encoded.height,
    thumb: await thumbnailOf(
      bitmap,
      encoded.blob.type === 'image/jpeg' ? output.matte : undefined,
    ),
    note: encoded.note,
    tiles,
    document,
  };
}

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
): Promise<OutputReport> {
  const output = settings.output ?? DEFAULT_OUTPUT;
  const encoded = await encodePicture(device, picture, output, sourceType);
  if (!live()) throw STALE;
  const document = settings.pdf
    ? await encodeDocumentOfPicture(
        device,
        picture,
        settings.pdf,
        artboardPieces(settings.artboards ?? []),
        live,
        shown,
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
  );
  return {
    blob: encoded.blob,
    width: encoded.width,
    height: encoded.height,
    thumb: await thumbnailFileOf(
      device,
      picture,
      encoded.blob.type === 'image/jpeg' ? output.matte : undefined,
    ),
    note: encoded.note,
    tiles,
    document,
  };
}
