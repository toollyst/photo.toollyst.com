import { fitFileName } from '@photo/doc';

import {
  compDocument,
  type NotDrawn,
  notDrawnSaid,
  openSheetPictures,
  renderDocument,
  rowDocument,
  sheetPicture,
  usePhotoStore,
  type Version,
} from '../../../entities/photo';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import type { Smaller } from '../../../shared/lib/smaller';
import { createZip } from '../../../shared/lib/zip';
import { pieceFileName } from './tiles';

/** What a data set's picture value names: a file beside the photo's sheet, or an open photo (its id or name). */
export const dataSetPicture = sheetPicture;

const HOW = {
  comp: { of: compDocument, ending: '-comps.zip', none: 'layer comps' },
  row: { of: rowDocument, ending: '-data-sets.zip', none: 'data sets' },
} as const;

/**
 * Photoshop's Layer Comps to Files and Data Sets as Files: the finished
 * file of the photo as each of its layer comps, or each data set, has it,
 * in one ZIP. The photo itself stays as it is; a picture a set names that
 * can't be found is left as it was.
 */
export async function versionFiles(
  photoId: string,
  kind: Version['kind'],
): Promise<{ blob: Blob; name: string; smaller?: Smaller }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const { of, ending, none } = HOW[kind];
  const versions =
    (kind === 'comp' ? photo.comps : photo.variables?.sets) ?? [];
  if (!versions.length) throw new Error(`This photo has no ${none}.`);
  const base = stripExtension(photo.name);
  const files: { name: string; blob: Blob }[] = [];
  const missing: NotDrawn[] = [];
  for (const [index, { id, name }] of versions.entries()) {
    const document = of(photo, id);
    const close = await openSheetPictures(document.steps);
    try {
      const blob = await renderDocument(
        `${kind}:${photoId}:${id}`,
        photo.source.blob,
        document,
        { photoId, missing: (layers) => missing.push(...layers) },
      );
      files.push({
        name: pieceFileName(base, index, extensionFor(blob.type), name),
        blob,
      });
    } finally {
      close();
    }
  }
  const smaller = notDrawnSaid(missing);
  return {
    blob: await createZip(files),
    name: fitFileName(base, ending),
    ...(smaller ? { smaller } : {}),
  };
}
