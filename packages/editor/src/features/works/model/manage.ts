import { usePhotoStore } from '../../../entities/photo';
import {
  dropWork,
  listWorkRecords,
  readWorkRecordOf,
  removeWorkFiles,
  setWorksSetting,
  useWorksStore,
} from '../../../entities/work';
import { photoSources } from '../../../shared/platform';
import { markForgotten, resetWorkSync, saveOpenWorks } from './sync';

const forgetRef = (ref: string | null | undefined) =>
  ref
    ? photoSources()
        .forget(ref)
        .catch(() => {})
    : undefined;

/**
 * Takes a work off this device: its settings, assets and thumbnail, and the
 * device's reference to its photo (the photo itself stays where it is).
 * Closes it first when it is open.
 */
export async function forgetWork(id: string) {
  markForgotten(id);
  if (usePhotoStore.getState().photos[id]) {
    usePhotoStore.getState().removePhoto(id);
  }
  const record = await readWorkRecordOf(id);
  if (record?.source.kind === 'file') await forgetRef(record.source.ref);
  await removeWorkFiles(id);
  dropWork(id);
}

/**
 * Keeps works on this device, or stops: turning them off forgets every
 * kept work (open photos stay open).
 */
export async function setWorksKept(on: boolean) {
  setWorksSetting(on);
  if (on) {
    saveOpenWorks();
    return;
  }
  resetWorkSync();
  for (const record of await listWorkRecords().catch(() => [])) {
    if (record.source.kind === 'file') await forgetRef(record.source.ref);
    await removeWorkFiles(record.id);
  }
  useWorksStore.setState({ works: [] });
}
