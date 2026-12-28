import {
  type GalleryPhoto,
  normalizeWebGallerySettings,
  type WebGallerySettings,
  webGalleryExports,
  webGalleryPages,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { failureSaid } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { allSaid, type Smaller } from '../../../shared/lib/smaller';
import { createZip, type ZipEntry } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import { type ExportEntry, exportEntries } from './export-photos';

/*
 * Lightroom's Web: open photos made into a site of plain files (doc's
 * `webGalleryPages`: a grid of thumbnails, a page a photo), its large
 * pictures and thumbnails made by Export with the gallery's settings, all
 * in one ZIP to open or put on any web host.
 */

/** A photo's first picture of an export (an artboard's, a PDF's output is skipped). */
function pictureOf(entries: readonly ExportEntry[], photoId: string) {
  return entries.find(
    (entry) =>
      entry.photoId === photoId && entry.blob.type.startsWith('image/'),
  );
}

/**
 * The open photos as a web gallery with the settings (made whole from
 * what is given): one ZIP. Throws when a photo isn't open or none gives a
 * picture.
 */
export async function galleryPhotos(
  photoIds: readonly string[],
  given: Partial<WebGallerySettings> | WebGallerySettings,
): Promise<{
  blob: Blob;
  name: string;
  photos: number;
  files: number;
  /** Says what of its pictures isn't as asked (a layer that couldn't be drawn). */
  smaller?: Smaller;
}> {
  if (!photoIds.length) throw new Error('No photos for a gallery.');
  const settings = normalizeWebGallerySettings(given);
  const ids = photoIds;
  const made = webGalleryExports(settings);
  const large = await exportEntries(ids, made.large);
  const thumbs = await exportEntries(ids, made.thumb);
  const photos: GalleryPhoto[] = [];
  const pictures: ZipEntry[] = [];
  for (const id of ids) {
    const big = pictureOf(large, id);
    const small = pictureOf(thumbs, id);
    if (!big || !small) continue;
    const at = { large: `images/${big.name}`, thumb: `thumbs/${small.name}` };
    photos.push({
      facts: big.facts,
      large: { path: at.large, width: big.width, height: big.height },
      thumb: { path: at.thumb, width: small.width, height: small.height },
    });
    pictures.push(
      { name: at.large, blob: big.blob },
      { name: at.thumb, blob: small.blob },
    );
  }
  if (!photos.length) throw new Error('No photo gives a picture.');
  const pages = webGalleryPages(settings, photos).map(
    (page): ZipEntry => ({
      name: page.path,
      blob: new Blob([page.text], {
        type: page.path.endsWith('.css') ? 'text/css' : 'text/html',
      }),
    }),
  );
  const files = [...pages, ...pictures];
  // Of each photo's large picture: its thumbnail lacks the same.
  const smaller = allSaid(...large.flatMap((entry) => entry.smaller ?? []));
  return {
    blob: await createZip(files),
    name: 'Web gallery.zip',
    photos: photos.length,
    files: files.length,
    ...(smaller ? { smaller } : {}),
  };
}

/**
 * Makes the gallery and saves it, saying how it went; the gallery, or
 * null when it failed.
 */
export async function downloadGallery(
  photoIds: readonly string[],
  settings: Partial<WebGallerySettings> | WebGallerySettings,
) {
  const progress = toast.add({
    type: 'loading',
    title: translate('Making the web gallery…'),
    timeout: 0,
  });
  try {
    const made = await holdingLeave('export', () =>
      galleryPhotos(photoIds, settings),
    );
    if (!(await saver().save(made.blob, made.name))) {
      toast.close(progress);
      return made;
    }
    toast.update(progress, {
      type: made.smaller ? 'info' : 'success',
      title: translate('Web gallery saved: {count} photos', {
        count: made.photos,
      }),
      ...(made.smaller ? { description: made.smaller.said } : {}),
      timeout: made.smaller ? 8000 : 4000,
    });
    return made;
  } catch (error) {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make the web gallery'),
      description: failureSaid(
        error,
        translate('Check that they are open, then try again.'),
      ),
      timeout: 6000,
    });
    return null;
  }
}
