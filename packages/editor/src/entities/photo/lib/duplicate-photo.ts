import { copySteps, openedAlone } from '@photo/doc';

import { photoOrigin, setPhotoOrigin } from '../model/origins';
import { usePhotoStore } from '../model/store';
import { createPhoto } from './create-photo';

/** "beach.jpg" → "beach copy.jpg" */
export function copyName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0
    ? `${name.slice(0, dot)} copy${name.slice(dot)}`
    : `${name} copy`;
}

/**
 * Opens a copy of a photo with its layers, next to it, and shows it. Steps
 * that bring in other photos (a collage, a PDF's pages) stay with the
 * original, as when layers are copied to other photos. Returns the copy's id.
 */
export async function duplicatePhoto(photoId: string): Promise<string> {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const { photo: copy } = await createPhoto(
    photo.source.blob,
    copyName(photo.name),
    undefined,
    { bits: photo.sourceBits },
  );
  const copied = copySteps(photo, photo.name);
  // The layers its file came with are the file's, so the copy's too; the snapshots taken are its own.
  const opened = openedAlone(photo.snapshots ?? []);
  store.addPhotos(
    [
      {
        ...copy,
        steps: copied.steps,
        groups: copied.groups ?? {},
        // A virtual copy, as Lightroom's: what was said about it comes along.
        info: photo.info,
        ...(opened.length ? { snapshots: opened } : {}),
      },
    ],
    { open: false },
  );
  // The same photo underneath: its work finds it where the original's does.
  const origin = photoOrigin(photoId);
  if (origin) setPhotoOrigin(copy.id, origin);
  usePhotoStore.getState().openPhoto(copy.id);
  return copy.id;
}
