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
