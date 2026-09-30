import { outputOf, usePhotoStore } from '@/src/entities/photo';
import { stripExtension } from '@/src/shared/lib/format';

import { downloadBlob } from '../ui/download-button';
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

export async function downloadOutput(photoId: string) {
  const latest = await latestResults(photoId);
  if (!latest) return;
  const base = stripExtension(latest.photo.name);
  const document = latest.results?.document;
  if (document) downloadBlob(document.blob, base);
  else
    downloadBlob(outputOf(latest.photo, latest.results).blob, `${base}-output`);
}

/** Saves every file of a split output as one ZIP. */
export async function downloadOutputTiles(photoId: string, baseName: string) {
  const latest = await latestResults(photoId);
  await downloadTilesZip(latest?.results?.tiles ?? [], baseName);
}
