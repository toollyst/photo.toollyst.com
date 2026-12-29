import {
  type History,
  type HistoryEntry,
  NO_HISTORY,
  putBack,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  forgetPast,
  historyOf,
  letAssetsGo,
  pastAssets,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/*
 * A photo's history let go of (Lightroom's Clear History): the photo stays
 * as it is, and what only its history had goes from the device. As long as
 * the notice that takes it back is there, the device keeps it all.
 */

/** The histories let go of that may still come back, by photo: how each comes to its end. */
const going = new Map<
  string,
  { history: History<HistoryEntry>; end: () => void }
>();

const CLEARED: History<HistoryEntry> = { ...NO_HISTORY, cut: true };

const hasEdits = ({ undo, redo, left }: History<HistoryEntry>) =>
  undo.length + redo.length + left.length > 0;

/** A photo's history as its work keeps it, `now` being the one it has. */
export function historyToKeep(
  photoId: string,
  now: History<HistoryEntry>,
): History<HistoryEntry> {
  const before = going.get(photoId)?.history;
  return before ? putBack(before, now) : now;
}

/** The photo closes: what was let go of stays so. */
export const endClearing = (photoId: string) => going.get(photoId)?.end();

/** Lets go of an open photo's history for good; whether there was any. */
export function dropHistory(photoId: string): boolean {
  const store = usePhotoStore.getState();
  const history = historyOf(store, photoId);
  if (!hasEdits(history)) return false;
  store.putHistory(photoId, CLEARED);
  letGo(photoId, history);
  return true;
}

/** What only a history had is no one's in this window either. */
function letGo(photoId: string, { undo, redo, left }: History<HistoryEntry>) {
  forgetPast(photoId);
  const entries = [...undo, ...redo, ...left.flatMap((each) => each.entries)];
  letAssetsGo(
    entries.flatMap(({ before, after }) => [
      ...pastAssets(before),
      ...pastAssets(after),
    ]),
  );
}

/** Lets go of an open photo's history, and says so in a notice that brings it back. */
export function clearHistory(photoId: string) {
  endClearing(photoId);
  const store = usePhotoStore.getState();
  const history = historyOf(store, photoId);
  if (!hasEdits(history)) return;
  let isBack = false;
  const end = () => {
    if (going.get(photoId)?.end !== end) return;
    going.delete(photoId);
    toast.close(notice);
    if (!isBack) letGo(photoId, history);
    // Its work is written as it is from now on.
    const now = usePhotoStore.getState();
    const kept = historyOf(now, photoId);
    now.putHistory(photoId, { ...kept, undo: [...kept.undo] });
  };
  going.set(photoId, { history, end });
  store.putHistory(photoId, CLEARED);
  const notice = toast.add({
    title: translate('History cleared'),
    description: translate('The photo stays as it is.'),
    actionProps: {
      children: translate('Undo'),
      onClick: () => {
        const now = usePhotoStore.getState();
        isBack = true;
        now.putHistory(photoId, putBack(history, historyOf(now, photoId)));
        end();
      },
    },
    onClose: () => end(),
  });
}
