import {
  type CollageSettings,
  collagePages,
  normalizeCollage,
} from '@photo/doc';

import { type NotDrawn, notDrawnSaid } from '../../../entities/photo';
import { type MadeFiles, type MakeHow, OPEN_ONLY, saidOf } from './make';
import { PageMaker } from './page-maker';
import { printPhotosOf } from './page-photos';

/** Photos laid out in one picture (doc's `collagePages`), or as many as the layout needs, a file each. */
export async function collageFiles(
  photoIds: readonly string[],
  given: Partial<CollageSettings> | CollageSettings,
  how: MakeHow = OPEN_ONLY,
): Promise<MadeFiles> {
  if (!photoIds.length) throw new Error('No photos to lay out.');
  const settings = normalizeCollage(given);
  const photos = await printPhotosOf(photoIds);
  const pages = collagePages(settings, photos);
  const { format, quality } = settings;
  const files: MadeFiles['files'] = [];
  const missing: NotDrawn[] = [];
  const maker = new PageMaker(photos, how.photoOf);
  try {
    for (const [index, page] of pages.entries()) {
      const [file] = await maker.draw(
        page,
        (on) => {
          missing.push(...on.missing);
          return on.files([
            {
              toolId: 'layer:encode',
              values: { mode: 'quality', format: `image/${format}`, quality },
            },
          ]);
        },
        how.signal,
      );
      files.push({
        name: `Collage${pages.length > 1 ? `-${index + 1}` : ''}.${format === 'jpeg' ? 'jpg' : 'png'}`,
        blob: file.blob,
      });
      how.onDone?.(index + 1, pages.length);
    }
  } finally {
    maker.close();
  }
  return {
    files,
    name: 'Collage',
    pages: files.length,
    ...saidOf(notDrawnSaid(missing, { photos: photoIds.length > 1 })),
  };
}
