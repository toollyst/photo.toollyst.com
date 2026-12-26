import { hasLooseEdge, isFlowProblem, keepEdgesFlow } from '@photo/doc';

import { commitFlow, photoPorts, usePhotoStore } from '../../../entities/photo';
import { useTools } from '../../../shared/tools';
import { useEdgeHand } from './edging';

/*
 * An edge refined on a mask is kept as the pixels it came to, so nothing
 * that changes under the layer has it found again. What a hand changed of
 * it, or of what it was refined on (a layer moved, whose mask partly stays
 * on the photo), is drawn anew once the hand rests, and is part of the undo
 * of that change. Until then, and where an agent did it, it is drawn from
 * its values: slower, never wrong.
 */

/** Nothing else was done for this long (ms): the hand rests. */
const RESTED = 300;

const under = new Set<string>();

/** Whether a hand is still at it, or its picture is on its way. */
const isBusy = (photoId: string) =>
  useTools.getState().following ||
  useEdgeHand.getState().on === photoId ||
  usePhotoStore.getState().computing[photoId];

/** Draws and keeps the edges a photo's last edit left to be drawn, in its undo; an edit that nothing can join is left as it is. */
async function keepEdges(photoId: string) {
  if (under.has(photoId) || isBusy(photoId)) return;
  const { photos, undoStack } = usePhotoStore.getState();
  const photo = photos[photoId];
  const made = undoStack[photoId]?.at(-1);
  if (!photo || !made?.key || made.after.steps !== photo.steps) return;
  const loose = photo.steps.find(
    (step) =>
      hasLooseEdge(photo, step.id) &&
      made.before.steps.find(({ id }) => id === step.id) !== step,
  );
  if (!loose) return;
  under.add(photoId);
  try {
    const flow = await keepEdgesFlow(photo, loose.id, photoPorts(photoId));
    const last = usePhotoStore.getState().undoStack[photoId]?.at(-1);
    if (isFlowProblem(flow)) return;
    const { key } = made;
    commitFlow(photoId, {
      ...flow,
      make: (now, others) => {
        const edit = last?.id === made.id ? flow.make(now, others) : null;
        return edit && { ...edit, key, mergeAnyTime: true };
      },
    });
  } catch (error) {
    // Drawn from its values, as an agent's is.
    console.warn(error);
  } finally {
    under.delete(photoId);
  }
}

/** Has the edges a hand left kept as it rests, on whichever photo; until called. */
export function startKeepingEdges(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const { activeId } = usePhotoStore.getState();
      if (activeId) void keepEdges(activeId);
    }, RESTED);
  };
  const stops = [
    usePhotoStore.subscribe((state, before) => {
      const id = state.activeId;
      if (
        id &&
        (state.photos[id]?.steps !== before.photos[id]?.steps ||
          (before.computing[id] && !state.computing[id]))
      ) {
        look();
      }
    }),
    useTools.subscribe((state, before) => {
      if (before.following && !state.following) look();
    }),
    useEdgeHand.subscribe((state, before) => {
      if (before.on && !state.on) look();
    }),
  ];
  return () => {
    clearTimeout(timer);
    for (const stop of stops) stop();
  };
}
