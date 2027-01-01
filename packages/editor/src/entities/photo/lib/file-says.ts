import type { FileMetadata } from '@photo/doc';

import { fileMetadata } from '../../../shared/lib/file-metadata';
import { fileLensSaid, type LensSaid } from '../../../shared/lib/lens-undone';
import { fileRawLens, type RawLens } from '../../../shared/lib/raw-lens';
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

/** EXIF's orientation of a photo turned so far, in degrees clockwise. */
const LIES = { 0: 1, 90: 6, 180: 3, 270: 8 } as const;

/** Which way the camera lay, as EXIF's orientation; the way it stands when the file doesn't say. */
export const photoLies = async (photoId: string): Promise<number> =>
  LIES[(await photoLensSaid(photoId)).turn];

/** What a photo's file says of its lens beside its name: what the camera undid of it, and which way it lay. */
export async function photoLensSaid(photoId: string): Promise<LensSaid> {
  const origin = photoOrigin(photoId);
  return origin?.kind === 'file'
    ? fileLensSaid(origin.file)
    : { done: null, turn: 0 };
}

/** What a RAW photo's own file tells of its lens. */
export async function photoRawLens(photoId: string): Promise<RawLens> {
  const origin = photoOrigin(photoId);
  return origin?.kind === 'file'
    ? fileRawLens(origin.file)
    : { lens: null, half: null, done: [] };
}
