import { usePhotoStore } from '../../../entities/photo';
import {
  dropWork,
  listWorkRecords,
  readWorkRecordOf,
  removeWorkFiles,
  setWorksSetting,
  useWorksStore,
  workRefs,
} from '../../../entities/work';
import { forgetUnusedRefs } from './refs';
import { markForgotten, resetWorkSync, saveOpenWorks } from './sync';

/**
 * Takes a work off this device: its settings, assets and thumbnail, and the
 * device's references to its photo and files, unless another work refers to
 * them (the files themselves stay where they are). Closes it first when it
 * is open.
 */
export async function forgetWork(id: string) {
  markForgotten(id);
  if (usePhotoStore.getState().photos[id]) {
    usePhotoStore.getState().removePhoto(id);
  }
  const record = await readWorkRecordOf(id);
  await removeWorkFiles(id);
  dropWork(id);
  if (record) await forgetUnusedRefs(workRefs(record));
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
  const refs: string[] = [];
  for (const record of await listWorkRecords().catch(() => [])) {
    refs.push(...workRefs(record));
    await removeWorkFiles(record.id);
  }
  useWorksStore.setState({ works: [] });
  await forgetUnusedRefs(refs);
}
