import { outputOf, usePhotoStore } from '../../../entities/photo';
import { stripExtension } from '../../../shared/lib/format';

import { downloadBlob } from '../ui/download-button';
import { fileFor, type SaveFor } from './save-for';
import { downloadTilesZip } from './tiles';

/**
 * A photo's results once edits still settling are computed, so a download
 * right after a change saves the change.
 */
async function latestResults(photoId: string) {
  await usePhotoStore.getState().computePhoto(photoId);
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  return photo ? { photo, results: results[photoId] } : null;
}

/** The file a photo saves as: its PDF when it makes one, else its image. */
export async function outputFile(photoId: string): Promise<Blob> {
  const latest = await latestResults(photoId);
  if (!latest) throw new Error('This photo is not open.');
  return (
    latest.results?.document?.blob ??
    outputOf(latest.photo, latest.results).blob
  );
}

/** Saves the photo's PDF, or its image as made for `saveFor`. */
export async function downloadOutput(
  photoId: string,
  saveFor: SaveFor = 'original',
) {
  const latest = await latestResults(photoId);
  if (!latest) return;
  const base = stripExtension(latest.photo.name);
  const document = latest.results?.document;
  if (document) return downloadBlob(document.blob, base);
  const output = outputOf(latest.photo, latest.results).blob;
  downloadBlob(await fileFor(latest.photo, output, saveFor), `${base}-output`);
}

/** Saves every file of a split output as one ZIP. */
export async function downloadOutputTiles(photoId: string, baseName: string) {
  const latest = await latestResults(photoId);
  await downloadTilesZip(latest?.results?.tiles ?? [], baseName);
}
