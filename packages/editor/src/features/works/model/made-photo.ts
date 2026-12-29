import {
  type FileMetadata,
  type Merged,
  NO_INFO,
  type PhotoInfo,
} from '@photo/doc';
import type { Size } from '@photo/engine';

import {
  createPhoto,
  discardPhoto,
  setPhotoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { worksKept } from '../../../entities/work';
import { keepMadeWork } from './sync';

/** What a photo the app made is: its pixels as a file no one has, what of, and what is said of it. */
export type MadePhoto = {
  blob: Blob;
  name: string;
  /** What it was merged of, to be merged again; null for a collage. */
  merged: Merged | null;
  /** What the file of the shot it is most of says. */
  file: FileMetadata | null;
  info?: PhotoInfo;
};

/**
 * Puts a photo the app made where the person is: on Home as a kept work,
 * not opened, or among the open photos with the one shown staying in
 * front. Where nothing is kept, or can be, it is open alone.
 */
export async function putMadePhoto({
  blob,
  name,
  merged,
  file,
  info = NO_INFO,
}: MadePhoto): Promise<{ id: string; name: string; size: Size }> {
  const { photo } = await createPhoto(blob, name, undefined, { quiet: true });
  const made = { ...photo, info };
  const { width, height } = photo.source;
  const put = { id: photo.id, name, size: { width, height } };
  const origin = {
    kind: 'made' as const,
    asset: crypto.randomUUID(),
    merged,
    file,
  };
  if (usePhotoStore.getState().activeId === null && worksKept()) {
    try {
      await keepMadeWork(made, origin);
      discardPhoto(made);
      return put;
    } catch {
      // The device keeps no more: it isn't lost while it is open.
    }
  }
  setPhotoOrigin(photo.id, origin);
  usePhotoStore.getState().addPhotos([made], { open: 'behind' });
  return put;
}
