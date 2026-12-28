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
import {
  type ExportEntry,
  type ExportTarget,
  openTarget,
  photoFiles,
  pictureMark,
} from './export-photos';

/*
 * Lightroom's Web: photos made into a site of plain files (doc's
 * `webGalleryPages`: a grid of thumbnails, a page a photo), its large
 * pictures and thumbnails made by Export with the gallery's settings, all
 * in one ZIP to open or put on any web host.
 */

/** How a gallery is made: where its photos come from, who hears how far it is and says to stop. */
export type GalleryHow = {
  photoOf: (id: string) => Promise<ExportTarget & { close?: () => void }>;
  signal?: AbortSignal;
  onDone?: (done: number, total: number) => void;
};

/** A photo's first picture of an export (an artboard's, a PDF's output is skipped). */
const pictureOf = (entries: readonly ExportEntry[]) =>
  entries.find(({ blob }) => blob.type.startsWith('image/'));

const TYPES: Record<string, string> = {
  css: 'text/css',
  html: 'text/html',
  js: 'text/javascript',
};

/**
 * The photos as a web gallery with the settings (made whole from what is
 * given): the files of its site, by their paths. Throws when a photo can't
 * be read or none gives a picture.
 */
export async function galleryFiles(
  photoIds: readonly string[],
  given: Partial<WebGallerySettings> | WebGallerySettings,
  { photoOf, signal, onDone }: GalleryHow = { photoOf: openTarget },
): Promise<{
  files: ZipEntry[];
  photos: GalleryPhoto[];
  /** Says what of its pictures isn't as asked (a layer that couldn't be drawn). */
  smaller?: Smaller;
}> {
  if (!photoIds.length) throw new Error('No photos for a gallery.');
  const settings = normalizeWebGallerySettings(given);
  const runs = Object.values(webGalleryExports(settings));
  const marks = await Promise.all(runs.map((run) => pictureMark(run)));
  const used = runs.map(() => new Set<string>());
  const photos: GalleryPhoto[] = [];
  const pictures: ZipEntry[] = [];
  const said: Smaller[] = [];
  const several = photoIds.length > 1;
  for (const [index, id] of photoIds.entries()) {
    signal?.throwIfAborted();
    const target = await photoOf(id);
    try {
      const made = await photoFiles(
        target,
        runs.map((run, i) => ({
          settings: run,
          how: { index, mark: marks[i], used: used[i], several },
        })),
      );
      const [big, small] = made.map(pictureOf);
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
      // Of its large picture: its thumbnail lacks the same.
      said.push(...(big.smaller ?? []));
    } finally {
      target.close?.();
    }
    onDone?.(index + 1, photoIds.length);
  }
  if (!photos.length) throw new Error('No photo gives a picture.');
  const pages = webGalleryPages(settings, photos).map(
    ({ path, text }): ZipEntry => ({
      name: path,
      blob: new Blob([text], {
        type: TYPES[path.split('.').at(-1) ?? ''] ?? 'text/plain',
      }),
    }),
  );
  const smaller = allSaid(...said);
  return {
    files: [...pages, ...pictures],
    photos,
    ...(smaller ? { smaller } : {}),
  };
}

/** The open photos' gallery as one ZIP. */
export async function galleryPhotos(
  photoIds: readonly string[],
  given: Partial<WebGallerySettings> | WebGallerySettings,
): Promise<{
  blob: Blob;
  name: string;
  photos: number;
  files: number;
  smaller?: Smaller;
}> {
  const { files, photos, smaller } = await galleryFiles(photoIds, given);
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
