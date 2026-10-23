import { leaveStacks, withoutWorks } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { usePhotoStore } from '../../../entities/photo';
import {
  dropWork,
  listWorkRecords,
  loadCollections,
  loadStacks,
  loadWorks,
  readWorkRecordOf,
  removeAllWorkFiles,
  removeWorkFiles,
  saveCollections,
  saveStacks,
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
  await removeAllWorkFiles();
  useWorksStore.setState({ works: [] });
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
