import { usePhotoStore } from '../../../entities/photo';
import { readWorkRecordOf } from '../../../entities/work';
import {
  type ExportTarget,
  openTarget,
} from '../../../features/download-image';
import { finishedPhoto } from '../../../features/open-photo';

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
  const { photo, finished, close } = await finishedPhoto(id);
  return {
    id,
    name: photo.name,
    info: record?.info ?? photo.info,
    document: photo,
    file: record?.file ?? null,
    finished,
    isOpen: false,
    close,
  };
}
