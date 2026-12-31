import type { FileMetadata } from '@photo/doc';

import { fileMetadata } from '../../../shared/lib/file-metadata';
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
