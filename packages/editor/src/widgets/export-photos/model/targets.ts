import { answersKnown, usePhotoStore } from '../../../entities/photo';
import { readWorkRecordOf } from '../../../entities/work';
import {
  type ExportTarget,
  openTarget,
} from '../../../features/download-image';
import { closedPhoto } from '../../../features/open-photo';

/**
 * A photo to make files of, and what lets go of it: an open one, or a work
 * drawn apart, which stays closed. Throws, saying why, when it can't be read.
 */
export async function targetOf(
  id: string,
): Promise<ExportTarget & { close: () => void }> {
  if (usePhotoStore.getState().photos[id]) {
    return { ...(await openTarget(id)), close: () => {} };
  }
  const record = await readWorkRecordOf(id).catch(() => null);
  const found = await closedPhoto(id);
  if (!found) {
    throw new Error(
      'Its file isn’t where it was, or the disk isn’t connected.',
    );
  }
  const { photo, key, close } = found;
  return {
    id,
    name: photo.name,
    info: record?.info ?? photo.info,
    document: photo,
    file: record?.file ?? null,
    finished: {
      id,
      name: photo.name,
      key,
      document: photo,
      source: photo.source.blob,
      known: answersKnown(id, photo),
    },
    isOpen: false,
    close,
  };
}
