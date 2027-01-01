import type { FileMetadata } from '@photo/doc';

import { fileMetadata } from '../../../shared/lib/file-metadata';
import { fileLensSaid, type LensSaid } from '../../../shared/lib/lens-undone';
import { photoOrigin } from '../model/origins';

/** What a photo's file says about how it was taken; null when it wasn't opened from a file. */
export async function photoFileSays(
  photoId: string,
): Promise<FileMetadata | null> {
  const origin = photoOrigin(photoId);
  return origin?.kind === 'file' ? fileMetadata(origin.file) : null;
}

/** The 35 mm equivalent a photo was taken at, by what its file says; null when it doesn't. */
export const photoFocal35 = async (photoId: string): Promise<number | null> =>
  (await photoFileSays(photoId))?.focal35 ?? null;

/** What a photo's file says of its lens beside its name: what the camera undid of it, and which way it lay. */
export async function photoLensSaid(photoId: string): Promise<LensSaid> {
  const origin = photoOrigin(photoId);
  return origin?.kind === 'file'
    ? fileLensSaid(origin.file)
    : { done: null, turn: 0 };
}
