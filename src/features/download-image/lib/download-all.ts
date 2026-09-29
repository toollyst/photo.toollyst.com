import { outputOf, usePhotoStore } from '@/src/entities/photo';
import { extensionFor, stripExtension } from '@/src/shared/lib/format';
import { createZip, type ZipEntry } from '@/src/shared/lib/zip';
import { toast } from '@/src/shared/ui/shadcn/toast';

import { saveBlob } from './save';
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

/** The files a photo saves as: its output, its PDF, or each file of a split output. */
function filesOf(photoId: string, used: Set<string>): ZipEntry[] {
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
  const output = outputOf(photo, results[photoId]);
  return [
    {
      name: uniqueName(used, `${base}.${extensionFor(output.type)}`),
      blob: output.blob,
    },
  ];
}

/** Runs every photo's steps and saves all the outputs in one ZIP, in Photos order. */
export async function downloadAllPhotos() {
  const { order, computePhoto } = usePhotoStore.getState();
  if (!order.length) return;
  const progress = toast.add({
    type: 'loading',
    title: `Preparing ${order.length} photos…`,
    timeout: 0,
  });
  try {
    for (const photoId of order) await computePhoto(photoId);
    const used = new Set<string>();
    const entries = order.flatMap((photoId) => filesOf(photoId, used));
    saveBlob(await createZip(entries), 'photos.zip');
    toast.update(progress, {
      type: 'success',
      title:
        entries.length === 1
          ? '1 file saved as a ZIP'
          : `${entries.length} files saved as a ZIP`,
      timeout: 4000,
    });
  } catch {
    toast.update(progress, {
      type: 'error',
      title: 'Couldn’t make the ZIP',
      description: 'Download the photos one by one instead.',
      timeout: 6000,
    });
  }
}
