import { type MoveNotice, moveNotice } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  type HistoryEntry,
  layerNameOf,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';

/** Long enough to read, and to look at the photo for what moved. */
const READ_MS = 10_000;

const WHY: Record<Extract<MoveNotice, { kind: 'moved' }>['by'], string> = {
  on: msg(
    'This moves the photo under them. To keep things in place, undo, do this first, then add the rest.',
  ),
  off: msg('The photo went back under them. Undo puts it as it was.'),
  under: msg('The photo moved under them. Undo puts it back.'),
};

function say(notice: MoveNotice, photo: Photo) {
  if (notice.kind === 'moved') {
    toast.add({
      type: 'info',
      title: translate('What is on the photo may have moved'),
      description: translate(WHY[notice.by]),
      timeout: READ_MS,
    });
    return;
  }
  const names = [
    ...new Set(
      notice.steps.map((step) =>
        shortenMiddle(translate(layerNameOf(photo, step))),
      ),
    ),
  ];
  toast.add({
    type: 'info',
    title: translate('Its frame doesn’t lean with the photo: {names}', {
      names: names.join(', '),
    }),
    description: translate(
      'Its middle is on the same place, its sides stay level. See that it still covers what it should.',
    ),
    timeout: READ_MS,
  });
}

/**
 * Says so, once, when an edit of the photo in front moved it under what is
 * on it (`moveNotice`): a person's, an agent's, settings pasted. Not for
 * Undo and Redo, which bring everything back, nor again of what was spoken
 * of as it came on and is only set another way since. Returns how to stop.
 */
export function startMoveNotices(): () => void {
  /** Edits spoken of, by the photo they were made on (one drag is one). */
  const said = new WeakSet<object>();
  /** What moved a photo and was spoken of, by its id, while it is on. */
  const known = new Set<string>();
  return usePhotoStore.subscribe((state, was) => {
    const id = state.activeId;
    if (!id || state.undoStack === was.undoStack) return;
    const photo = state.photos[id];
    const entry = state.undoStack[id]?.at(-1);
    if (!photo || !entry || entry === was.undoStack[id]?.at(-1)) return;
    if (isHistory(entry, was.undoStack[id], was.redoStack[id])) return;
    if (said.has(entry.before)) return;
    const notice = moveNotice(entry.before, entry.after, photo.source);
    if (!notice) return;
    said.add(entry.before);
    if (notice.kind === 'moved') {
      const ids = notice.steps.map((step) => step.id);
      if (notice.by === 'under' && ids.every((each) => known.has(each))) return;
      for (const each of ids) {
        if (notice.by === 'off') known.delete(each);
        else known.add(each);
      }
    }
    say(notice, photo);
  });
}

/** Whether the last edit in the list is one that was there before: undone to, or redone. */
const isHistory = (
  entry: HistoryEntry,
  undo: readonly HistoryEntry[] = [],
  redo: readonly HistoryEntry[] = [],
) => undo.includes(entry) || redo.includes(entry);
