import {
  isStepOn,
  isSwitched,
  removeStep,
  toggleStep,
  turnOffAll,
} from '@photo/doc';
import {
  drawnFirst,
  historyOf,
  usePhotoStore,
  useProposalDrawing,
} from '@photo/editor';

import { stopErasing } from './erasing';
import { triedHeld } from './held';

/** A layer that takes long, at work: how much of it is done, how long is left once that can be told, and what it says. */
export type LongLayer = {
  done: number;
  total: number;
  left?: number;
  message: string;
  /** Of what an agent proposes: it stops as that is discarded. */
  proposed: boolean;
};

/**
 * The long layer at work on a photo, or on what an agent proposes for it;
 * null when none is. A photo's goes the moment its layer is turned off,
 * before the photo is drawn without it.
 */
export function useLongLayer(photoId: string): LongLayer | null {
  const own = usePhotoStore((s) => s.progress[photoId]);
  const at = own?.step;
  const on = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    const step = photo?.steps.find(({ id }) => id === at);
    return !!step && isStepOn(photo, step);
  });
  const said = usePhotoStore((s) => s.status[photoId]);
  const drawing = useProposalDrawing((s) => s[photoId]);
  if (drawing?.progress) {
    return {
      ...drawing.progress,
      message: drawing.message ?? '',
      proposed: true,
    };
  }
  return on && own && own.done < own.total
    ? { ...own, message: said ?? '', proposed: false }
    : null;
}

/** Turns AI noise or shake reduction off as its switch does: what it is set to kept, one undo. */
const switchOff = (photoId: string, toolId: string) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = turnOffAll(photo, toolId);
    if (!edit) triedHeld();
    return edit;
  });

/**
 * Stops the long layer at work. What a hand erased and never saw filled is
 * as if it never was (`erasing.ts`). Another one drawn for the first time (a fill just
 * made) goes: the photo is as it was before it was asked for. One worked
 * out again (its values changed, the photo opened again) is turned off, all
 * it is set to kept.
 */
export function stopLongLayer(photoId: string) {
  const store = usePhotoStore.getState();
  const { photos, progress } = store;
  const photo = photos[photoId];
  const index =
    photo?.steps.findIndex(({ id }) => id === progress[photoId]?.step) ?? -1;
  const step = photo?.steps[index];
  if (!step) return;
  if (isSwitched(step.toolId)) return switchOff(photoId, step.toolId);
  if (stopErasing(photoId, step.id)) return;
  if (!drawnFirst(photoId, step.id)) {
    return store.edit(photoId, (now) => toggleStep(now, index));
  }
  const last = historyOf(store, photoId).undo.at(-1);
  const had = ({ steps }: Pick<typeof photo, 'steps'>) =>
    steps.some(({ id }) => id === step.id);
  if (last && had(last.after) && !had(last.before)) return store.undo(photoId);
  return store.edit(photoId, (now) => removeStep(now, index));
}
