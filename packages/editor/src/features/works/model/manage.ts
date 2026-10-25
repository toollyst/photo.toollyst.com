import { leaveStacks, withoutWorks } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { usePhotoStore } from '../../../entities/photo';
import {
  changeKeptCollections,
  changeKeptStacks,
  dropWork,
  forgetKeptLists,
  listWorkRecords,
  loadWorks,
  readWorkRecordOf,
  removeAllWorkFiles,
  removeWorkFiles,
  setWorksSetting,
  useWorksStore,
  workRefs,
} from '../../../entities/work';
import { hostWords } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { forgetUnusedRefs } from './refs';
import { markForgotten, resetWorkSync, saveOpenWorks } from './sync';

/**
 * Takes a work off this device: its settings, assets and thumbnail, and the
 * device's references to its photo and files, unless another work refers to
 * them (the files themselves stay where they are). Closes it first when it
 * is open. Throws when the work itself can't be removed: then it stays in
 * Recent. Once it is gone, resolves to whether the rest went too: false when
 * its collections, its stack or the references couldn't be tidied after it.
 */
export async function forgetWork(id: string): Promise<boolean> {
  markForgotten(id);
  if (usePhotoStore.getState().photos[id]) {
    usePhotoStore.getState().removePhoto(id);
  }
  const record = await readWorkRecordOf(id);
  await removeWorkFiles(id);
  dropWork(id);
  try {
    const left = await leaveCollections([id]);
    if (record) await forgetUnusedRefs(workRefs(record));
    return left;
  } catch {
    // The device failed us after the work went: it is gone all the same.
    return false;
  }
}

/**
 * Forgotten works leave the collections and the stack they were in;
 * whether they did.
 */
async function leaveCollections(ids: string[]): Promise<boolean> {
  let saved = true;
  const failed = () => {
    saved = false;
  };
  await changeKeptCollections((collections) => {
    const next = withoutWorks(collections, ids);
    return next.some((each, i) => each !== collections[i]) ? next : null;
  }).catch(failed);
  await changeKeptStacks((stacks) => {
    const left = leaveStacks(stacks, ids);
    return JSON.stringify(left) !== JSON.stringify(stacks) ? left : null;
  }).catch(failed);
  return saved;
}

/**
 * Keeps works on this device, or stops: turning them off forgets every
 * kept work and the library about them (open photos stay open). Throws
 * when the device won't remember the setting (then nothing is removed) or
 * can't remove the works.
 */
export async function setWorksKept(on: boolean) {
  setWorksSetting(on);
  if (on) {
    saveOpenWorks();
    return;
  }
  resetWorkSync();
  const refs = (await listWorkRecords().catch(() => [])).flatMap(workRefs);
  // A library change already under way finishes first, so it can't write
  // after the files go; what is read meanwhile goes with the rest (RT-174).
  await forgetKeptLists();
  await removeAllWorkFiles();
  useWorksStore.setState({ works: [] });
  await forgetKeptLists();
  await forgetUnusedRefs(refs);
}

/**
 * `setWorksKept` for a switch: says so when it didn't happen. Resolves to
 * whether works are now kept as asked.
 */
export async function turnRecent(on: boolean): Promise<boolean> {
  try {
    await setWorksKept(on);
    return true;
  } catch {
    void loadWorks().catch(() => {});
    toast.add({
      type: 'error',
      title: on
        ? translate('Couldn’t turn on Recent')
        : translate('Couldn’t turn off Recent'),
      description: translate('{device} didn’t let it change. Try again.', {
        device: translate(hostWords().device),
      }),
    });
    return false;
  }
}
