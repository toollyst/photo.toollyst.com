import { applyDataSet, fitFileName, settle } from '@photo/doc';

import {
  type NotDrawn,
  notDrawnSaid,
  photoNamed,
  renderDocument,
  usePhotoStore,
} from '../../../entities/photo';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import type { Smaller } from '../../../shared/lib/smaller';
import { createZip } from '../../../shared/lib/zip';
import { pieceFileName } from './tiles';

/** The open photo a data set's picture value names (its id or name). */
export function dataSetPicture(value: string): string | null {
  const { photos, order } = usePhotoStore.getState();
  return photoNamed(photos, order, value);
}

/**
 * Photoshop's Export › Data Sets as Files: the finished file of the
 * design as each data set has it, in one ZIP. The photo itself stays as
 * it is; a picture a set names that isn't open is left as it was.
 */
export async function dataSetFiles(
  photoId: string,
): Promise<{ blob: Blob; name: string; smaller?: Smaller }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const sets = photo.variables?.sets ?? [];
  if (!sets.length) throw new Error('This photo has no data sets.');
  const base = stripExtension(photo.name);
  const files: { name: string; blob: Blob }[] = [];
  const missing: NotDrawn[] = [];
  for (const [index, set] of sets.entries()) {
    const made = applyDataSet(photo, set.id, dataSetPicture);
    const document = made ? settle(photo, made) : photo;
    const blob = await renderDocument(
      `data-set:${photoId}:${set.id}`,
      photo.source.blob,
      document,
      { of: photoId, missing: (layers) => missing.push(...layers) },
    );
    files.push({
      name: pieceFileName(base, index, extensionFor(blob.type), set.name),
      blob,
    });
  }
  const smaller = notDrawnSaid(missing);
  return {
    blob: await createZip(files),
    name: fitFileName(base, '-data-sets.zip'),
    ...(smaller ? { smaller } : {}),
  };
}
