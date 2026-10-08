import { DEFAULT_OUTPUT, encodeBitmap, thumbnailOf } from '../encode';
import type { OutputReport } from '../protocol';
import { type Node, type PhotoState, STALE } from '../state';
import { encodeDocument } from './pdf';
import { encodeTiles } from './tiles';

/*
 * Worker only. The files a run's result downloads as: the image its output
 * layers ask for and, with it, the PDF or the tiles.
 */

export async function encodeOutput(
  photo: PhotoState,
  node: Node,
  live: () => boolean,
): Promise<OutputReport> {
  const { bitmap, settings } = node;
  if (
    bitmap === photo.source &&
    !settings.output &&
    !settings.split &&
    !settings.pdf
  ) {
    return {
      blob: null,
      width: bitmap.width,
      height: bitmap.height,
      thumb: null,
      tiles: [],
    };
  }
  const output = settings.output ?? DEFAULT_OUTPUT;
  const encoded = await encodeBitmap(bitmap, output, photo.sourceType);
  if (!live()) throw STALE;
  const document = settings.pdf
    ? await encodeDocument(bitmap, settings.pdf, live)
    : undefined;
  if (!live()) throw STALE;
  const tiles = await encodeTiles(bitmap, settings, photo.sourceType, live);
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
