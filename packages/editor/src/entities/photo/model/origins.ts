import type { FileMetadata, Merged } from '@photo/doc';
import type { PhotoRef, PhotoStamp } from '@photo/platform';

import { fileMetadata } from '../../../shared/lib/file-metadata';

/**
 * Where an open photo's pixels came from, so its work can find them again
 * instead of keeping a copy (docs/release-plan.md §5a):
 * - `file`: the file it was opened from, as the person had it (a HEIC photo
 *   before it was converted, a project file whose photo is inside). `ref`
 *   is the device's reference to it once remembered, null when the device
 *   can't find it again (a pasted picture), unset until asked.
 *   `inProject`: one of the other photos a project file carries (the
 *   photos its layers read), by its id in the file. `now`: which file is
 *   there since a project was saved over the one it was opened from.
 *   `small`: the file is away, and `file` stands in for it: a copy kept
 *   with its work, this long a side (`now`: which file it was).
 * - `canvas`: made by the app, so made again: a blank canvas of one color
 *   (`background`), or clear (null) as drawings and Photoshop files open.
 * - `made`: pixels the app made that no file has (several shots merged),
 *   kept with its work as the asset `asset`; `merged`: what of and how,
 *   null for what isn't a merge.
 *   `file`: what the file of the shot it is most of says about itself.
 */
export type PhotoOrigin =
  | {
      kind: 'file';
      file: File;
      ref?: PhotoRef | null;
      inProject?: string;
      now?: PhotoStamp;
      small?: number;
    }
  | { kind: 'canvas'; background: string | null }
  | {
      kind: 'made';
      asset: string;
      merged: Merged | null;
      file: FileMetadata | null;
    };

const origins = new Map<string, PhotoOrigin>();

/** Notes where a photo came from, when it opens. */
export function setPhotoOrigin(photoId: string, origin: PhotoOrigin) {
  origins.set(photoId, origin);
}

/** Where the photo came from; null when nobody said. */
export const photoOrigin = (photoId: string): PhotoOrigin | null =>
  origins.get(photoId) ?? null;

/** The photo closed: nothing more to find for it. */
export function forgetPhotoOrigin(photoId: string) {
  origins.delete(photoId);
}

/** What each of the person's files says about itself, read once per file. */
const facts = new WeakMap<File, Promise<FileMetadata>>();

/** What the file an open photo came from says about itself (a merged one's, its shot's); null for a canvas. */
export function factsOf(
  origin: PhotoOrigin | null,
): Promise<FileMetadata> | null {
  if (origin?.kind === 'made') {
    return origin.file ? Promise.resolve(origin.file) : null;
  }
  if (origin?.kind !== 'file') return null;
  let read = facts.get(origin.file);
  if (!read) {
    read = fileMetadata(origin.file);
    facts.set(origin.file, read);
  }
  return read;
}
