import { toast } from '@photo/ui/components/toast';
import {
  computedPhoto,
  failureSaid,
  notDrawn,
  notDrawnSaid,
  outputOf,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { createZip, type ZipEntry } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import { fileFor, type SaveFor } from './save-for';
import { tileFileName } from './tiles';

/** "sunset.jpg", then "sunset-2.jpg" if two photos share a name. */
function uniqueName(used: Set<string>, name: string): string {
  const dot = name.lastIndexOf('.');
  const [base, ext] =
    dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let candidate = name;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) {
    candidate = `${base}-${n}${ext}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * The files a photo saves as: its output (made for `saveFor`), its PDF, or
 * each file of a split output.
 */
async function filesOf(
  photoId: string,
  used: Set<string>,
  saveFor: SaveFor,
): Promise<ZipEntry[]> {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return [];
  const base = stripExtension(photo.name);
  const document = results[photoId]?.document;
  if (document) {
    return [{ name: uniqueName(used, `${base}.pdf`), blob: document.blob }];
  }
  const tiles = results[photoId]?.tiles ?? [];
  if (tiles.length) {
    return tiles.map((tile, index) => ({
      name: uniqueName(used, tileFileName(base, index, tile)),
      blob: tile.blob,
    }));
  }
  const output = outputOf(photo, results[photoId]).blob;
  const blob = await fileFor(photo, output, saveFor);
  return [
    { name: uniqueName(used, `${base}.${extensionFor(blob.type)}`), blob },
  ];
}

/** Runs every photo's steps and saves all the outputs in one ZIP, in Photos order. */
export async function downloadAllPhotos(saveFor: SaveFor = 'original') {
  const { order } = usePhotoStore.getState();
  if (!order.length) return;
  const progress = toast.add({
    type: 'loading',
    title: translate('Preparing {count} photos…', { count: order.length }),
    timeout: 0,
  });
  try {
    for (const photoId of order) await computedPhoto(photoId);
    const used = new Set<string>();
    const entries: ZipEntry[] = [];
    for (const photoId of order) {
      entries.push(...(await filesOf(photoId, used, saveFor)));
    }
    if (!(await saver().save(await createZip(entries), 'photos.zip'))) {
      toast.close(progress);
      return;
    }
    // A photo saved without one of its layers is never a surprise.
    const missing = notDrawnSaid(notDrawn(order), {
      photos: order.length > 1,
    });
    toast.update(progress, {
      type: missing ? 'info' : 'success',
      title:
        entries.length === 1
          ? translate('1 file saved as a ZIP')
          : translate('{count} files saved as a ZIP', {
              count: entries.length,
            }),
      ...(missing ? { description: missing.said } : {}),
      timeout: missing ? 8000 : 4000,
    });
  } catch (error) {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make the ZIP'),
      description: failureSaid(
        error,
        translate('Download the photos one by one instead.'),
      ),
      timeout: 6000,
    });
  }
}
