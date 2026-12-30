import {
  answersKnown,
  openSheetPictures,
  usePhotoStore,
  versionIn,
  versionOf,
} from '../../../entities/photo';
import { readWorkRecordOf } from '../../../entities/work';
import {
  type ExportTarget,
  openTarget,
} from '../../../features/download-image';
import { finishedPhoto } from '../../../features/open-photo';

/** A version of an open photo (a layer comp, a row of its sheet), drawn beside it: the photo stays as it is. */
async function versionTarget(
  id: string,
): Promise<ExportTarget & { close: () => void }> {
  const version = versionOf(id);
  if (!version) throw new Error('It isn’t there any more.');
  const { photo, name, document } = version;
  const [close, record] = await Promise.all([
    openSheetPictures(document.steps),
    readWorkRecordOf(photo.id).catch(() => null),
  ]);
  return {
    id,
    name,
    info: photo.info,
    document,
    file: record?.file ?? null,
    finished: {
      id: photo.id,
      name,
      key: photo.id,
      document,
      source: photo.source.blob,
      known: answersKnown(photo.id, document),
    },
    isOpen: false,
    close,
  };
}

/**
 * A photo to make files of, and what lets go of it: an open one, or a work
 * drawn apart, which stays closed; or a version of an open one, by its own id
 * (`versionId`). Throws, saying why, when it can't be read.
 */
export async function targetOf(
  id: string,
): Promise<ExportTarget & { close: () => void }> {
  if (versionIn(id)) return versionTarget(id);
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
