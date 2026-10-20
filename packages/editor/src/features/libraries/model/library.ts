import {
  type DocumentLibrary,
  type LibraryKind,
  libraryPart,
  readLibrary,
  removeFromLibrary,
  saveToLibrary,
  takeFromLibrary,
} from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { settings } from '../../../shared/platform';

/*
 * Libraries, as Illustrator's and Photoshop's: swatches and text and
 * graphic styles kept on this device, apart from any photo, to save from
 * one and use in another. Using one copies it into the photo, so a photo
 * never depends on the library (or this device).
 */

const KEY = 'toollyst:library';

/** What the library holds; empty when the device keeps nothing. */
export function sharedLibrary(): DocumentLibrary {
  try {
    return readLibrary(JSON.parse(settings().get(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

/** Keeps the library as given; false when the device keeps nothing. */
export function keepSharedLibrary(library: DocumentLibrary): boolean {
  try {
    settings().set(KEY, JSON.stringify(library));
    return true;
  } catch {
    return false;
  }
}

/**
 * Items of a photo's library saved into the shared one (those with these
 * ids, of these kinds; all when null): one by a name it has takes its
 * place. Their ids in the library; null when nothing changes or the device
 * keeps nothing.
 */
export function saveToSharedLibrary(
  photoId: string,
  ids: readonly string[] | null = null,
  kinds: readonly LibraryKind[] | null = null,
): string[] | null {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const saved = saveToLibrary(
    sharedLibrary(),
    libraryPart(photo.library ?? {}, ids, kinds),
  );
  if (!saved || !keepSharedLibrary(saved.library)) return null;
  return saved.ids;
}

/** Items taken out of the shared library; whether any were. */
export function removeFromSharedLibrary(ids: readonly string[]): boolean {
  const less = removeFromLibrary(sharedLibrary(), ids);
  return less !== null && keepSharedLibrary(less);
}

/**
 * Items of the shared library (these ids; all when null) copied into a
 * photo, as one undo; the photo's new ids, or null when it has them all.
 */
export function takeFromSharedLibrary(
  photoId: string,
  ids: readonly string[] | null = null,
): string[] | null {
  const items = libraryPart(sharedLibrary(), ids);
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => takeFromLibrary(photo, items)) ?? null
  );
}
