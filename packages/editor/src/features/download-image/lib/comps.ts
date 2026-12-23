import { applyComp, fitFileName, settle } from '@photo/doc';

import {
  type NotDrawn,
  notDrawnSaid,
  renderDocument,
  usePhotoStore,
} from '../../../entities/photo';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import type { Smaller } from '../../../shared/lib/smaller';
import { createZip } from '../../../shared/lib/zip';
import { pieceFileName } from './tiles';

/**
 * Photoshop's Layer Comps to Files: the finished file of each layer comp,
 * as the layers are in it, in one ZIP. The photo itself stays as it is.
 */
export async function compFiles(
  photoId: string,
): Promise<{ blob: Blob; name: string; smaller?: Smaller }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const comps = photo.comps ?? [];
  if (!comps.length) throw new Error('This photo has no layer comps.');
  const base = stripExtension(photo.name);
  const files: { name: string; blob: Blob }[] = [];
  const missing: NotDrawn[] = [];
  for (const [index, comp] of comps.entries()) {
    const made = applyComp(photo, comp.id);
    const document = made ? settle(photo, made) : photo;
    const blob = await renderDocument(
      `comp:${photoId}:${comp.id}`,
      photo.source.blob,
      document,
      { of: photoId, missing: (layers) => missing.push(...layers) },
    );
    files.push({
      name: pieceFileName(base, index, extensionFor(blob.type), comp.name),
      blob,
    });
  }
  const smaller = notDrawnSaid(missing);
  return {
    blob: await createZip(files),
    name: fitFileName(base, '-comps.zip'),
    ...(smaller ? { smaller } : {}),
  };
}
