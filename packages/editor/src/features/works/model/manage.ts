import { leaveStacks, withoutWorks } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import {
  dropWork,
  listWorkRecords,
  loadCollections,
  loadStacks,
  readWorkRecordOf,
  removeWorkFiles,
  saveCollections,
  saveStacks,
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
  await leaveCollections([id]);
  if (record) await forgetUnusedRefs(workRefs(record));
}

/** Forgotten works leave the collections and the stack they were in. */
async function leaveCollections(ids: string[]) {
  const collections = await loadCollections();
  const next = withoutWorks(collections, ids);
  if (next.some((each, i) => each !== collections[i])) {
    await saveCollections(next).catch(() => undefined);
  }
  const stacks = await loadStacks();
  const left = leaveStacks(stacks, ids);
  if (JSON.stringify(left) !== JSON.stringify(stacks)) {
    await saveStacks(left).catch(() => undefined);
  }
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
  const gone: string[] = [];
  for (const record of await listWorkRecords().catch(() => [])) {
    refs.push(...workRefs(record));
    gone.push(record.id);
    await removeWorkFiles(record.id);
  }
  useWorksStore.setState({ works: [] });
  await leaveCollections(gone);
  await forgetUnusedRefs(refs);
}
