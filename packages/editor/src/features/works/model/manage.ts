import { leaveStacks, withoutWorks } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { usePhotoStore } from '../../../entities/photo';
import {
  bringBack,
  changeKeptCollections,
  changeKeptStacks,
  dropAllWorks,
  dropWork,
  forgetKeptLists,
  goneWorks,
  keptWorkRefs,
  readWorkRecordOf,
  readWorksAgain,
  removeAllWorkFiles,
  removeWorkFiles,
  setWorksSetting,
  takeWorks,
  useWorksStore,
  type Work,
  workRefs,
} from '../../../entities/work';
import { hostWords } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { eachOf } from '../../../shared/lib/each-of';
import { shortenMiddle } from '../../../shared/lib/format';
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
  const { whole, failed } = await forgetWorks([id]);
  if (failed.length) throw failed[0].error;
  return whole;
}

/** How many works go at once. */
const AT_ONCE = 16;

/**
 * Takes works off this device (`forgetWork`): what they share is tidied
 * once for all of them. Those that couldn't be removed are in `failed`, and
 * stay in Recent.
 */
export async function forgetWorks(ids: readonly string[]): Promise<{
  whole: boolean;
  failed: { id: string; error: unknown }[];
}> {
  const failed: { id: string; error: unknown }[] = [];
  const gone: string[] = [];
  const refs = new Set<string>();
  await eachOf(new Set(ids), AT_ONCE, async (id) => {
    try {
      markForgotten(id);
      if (usePhotoStore.getState().photos[id]) {
        usePhotoStore.getState().removePhoto(id);
      }
      const record = await readWorkRecordOf(id);
      await removeWorkFiles(id);
      dropWork(id);
      gone.push(id);
      for (const ref of record ? workRefs(record) : []) refs.add(ref);
    } catch (error) {
      bringBack([id]);
      failed.push({ id, error });
    }
  });
  try {
    const whole = await leaveCollections(gone);
    await forgetUnusedRefs(refs);
    return { whole, failed };
  } catch {
    // The device failed us after the works went: they are gone all the same.
    return { whole: false, failed };
  }
}

let tidied = false;

/**
 * Lets go for good of works taken out before the app went: the notice that
 * could bring them back is gone too. Once a visit, after the works are read.
 */
export async function tidyTakenWorks() {
  if (tidied) return;
  tidied = true;
  const gone = goneWorks();
  if (gone.length) await forgetWorks(gone);
}

const nameOf = (work: Work | undefined) => shortenMiddle(work?.name ?? '');

/**
 * Takes works out of Recent at once, and says so in a notice that brings
 * them back as they were; they go from the device when it closes.
 */
export function removeFromRecent(ids: readonly string[]) {
  const works = (useWorksStore.getState().works ?? []).filter((work) =>
    ids.includes(work.id),
  );
  if (!works.length) return;
  const all = works.map((work) => work.id);
  takeWorks(all);
  let back = false;
  const notice = toast.add({
    title:
      works.length === 1
        ? translate('Removed {name} from Recent', { name: nameOf(works[0]) })
        : translate('Removed {count} photos from Recent', {
            count: works.length,
          }),
    description: translate('Your files stay where they are.'),
    actionProps: {
      children: translate('Undo'),
      onClick: () => {
        back = true;
        bringBack(all);
        toast.close(notice);
      },
    },
    onClose: () => {
      if (!back) void finish(all, works);
    },
  });
}

/** Forgets them for good; says it when some couldn't go. */
async function finish(ids: readonly string[], works: readonly Work[]) {
  const { whole, failed } = await forgetWorks(ids);
  if (failed.length) {
    toast.add({
      type: 'error',
      title:
        failed.length === 1
          ? translate('Couldn’t remove {name} from Recent', {
              name: nameOf(works.find((work) => work.id === failed[0].id)),
            })
          : translate('Couldn’t remove {count} photos from Recent', {
              count: failed.length,
            }),
      description: translate('Try again.'),
    });
  } else if (!whole) {
    toast.add({
      type: 'warning',
      title: translate('Something of what you removed is still here'),
      description: translate(
        'A collection or this device’s link to its file may still mention it.',
      ),
    });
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
  // Where one can't be read, those that could.
  const refs =
    (await keptWorkRefs()) ??
    (useWorksStore.getState().works ?? []).flatMap((work) => work.refs);
  // A library change already under way finishes first, so it can't write
  // after the files go; what is read meanwhile goes with the rest (RT-174).
  await forgetKeptLists();
  await removeAllWorkFiles();
  dropAllWorks();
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
    void readWorksAgain().catch(() => {});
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
