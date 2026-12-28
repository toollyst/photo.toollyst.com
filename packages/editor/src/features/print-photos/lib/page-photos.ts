import {
  layerCanvas,
  type PhotoDocument,
  type PrintPhoto,
  readDocument,
} from '@photo/doc';
import type { Size } from '@photo/engine';

import {
  computedPhoto,
  type FinishedOf,
  factsOf,
  finishedOf,
  outputOf,
  photoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { readWorkDocument, readWorkRecordOf } from '../../../entities/work';
import { stripExtension } from '../../../shared/lib/format';

/*
 * What Lightroom's output modules (Print, Book, Slideshow) take of a
 * photo: how large its finished picture is and what its words can say,
 * told without opening it; and its pixels, when a page is drawn.
 */

/** A photo's pixels to draw on a page, and what lets go of them. Throws, saying why, when it can't be read. */
export type PagePhoto = { finished: FinishedOf; close: () => void };
export type PhotoGiver = (id: string) => Promise<PagePhoto>;

/** The open photos alone. */
export const openPhoto: PhotoGiver = async (id) => {
  await computedPhoto(id);
  return { finished: finishedOf(id), close: () => {} };
};

/** Today, as the person's calendar has it: YYYY-MM-DD. */
function today() {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** How large a document leaves a photo `source` large, as far as it tells without being drawn: as `thumb` is shaped where only drawing tells. */
export function finishedSize(
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  source: Size,
  thumb: Size | null,
): Size {
  const size = layerCanvas(document, source);
  if (size) {
    return { width: Math.round(size.width), height: Math.round(size.height) };
  }
  if (!thumb) return source;
  const long = Math.max(source.width, source.height);
  const scale = long / Math.max(thumb.width, thumb.height);
  return {
    width: Math.max(1, Math.round(thumb.width * scale)),
    height: Math.max(1, Math.round(thumb.height * scale)),
  };
}

/** What a photo prints as: its finished picture's size and what a caption can say. Throws when there is no such photo. */
export async function printPhoto(id: string): Promise<PrintPhoto> {
  const open = usePhotoStore.getState().photos[id];
  const record = await readWorkRecordOf(id).catch(() => null);
  let name: string;
  let size: Size;
  if (open) {
    name = open.name;
    const known = layerCanvas(open, open.source);
    if (known) size = finishedSize(open, open.source, null);
    else {
      const { photo, results } = await computedPhoto(id);
      const { width, height } = outputOf(photo, results);
      size = { width, height };
    }
  } else {
    if (!record) throw new Error('This photo is not there.');
    name = record.name;
    size = finishedSize(
      readDocument(await readWorkDocument(id)),
      record,
      record.thumb,
    );
  }
  return {
    id,
    size,
    facts: {
      name: stripExtension(name),
      info: open?.info ?? record?.info,
      file:
        record?.file ?? (open ? await factsOf(photoOrigin(id)) : null) ?? null,
      ...size,
      today: today(),
    },
  };
}

/** `printPhoto` of each, in order. */
export async function printPhotosOf(
  ids: readonly string[],
): Promise<PrintPhoto[]> {
  const photos: PrintPhoto[] = [];
  for (const id of ids) photos.push(await printPhoto(id));
  return photos;
}

/** The photo behind every page (`backdrop`), open or not; null when there is none, or it is gone. */
export const backdropOf = async (
  backdrop: { photo: string } | null,
): Promise<PrintPhoto | null> =>
  backdrop ? printPhoto(backdrop.photo).catch(() => null) : null;
