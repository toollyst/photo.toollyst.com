import { DENOISE_TOOL, isStepOn, turnOffAll } from '@photo/doc';
import { usePhotoStore, useProposalDrawing } from '@photo/editor';

import { triedHeld } from './held';

/** A layer that takes minutes, at work: how much of it is done, how long is left once that can be told, and what it says. */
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
  const on = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo?.steps.some(
      (step) => step.toolId === DENOISE_TOOL && isStepOn(photo, step),
    );
  });
  const own = usePhotoStore((s) => s.progress[photoId]);
  const said = usePhotoStore((s) => s.status[photoId]);
  const drawing = useProposalDrawing((s) => s[photoId]);
  if (drawing?.progress) {
    return {
      ...drawing.progress,
      message: drawing.message ?? '',
      proposed: true,
    };
  }
  return on && own ? { ...own, message: said ?? '', proposed: false } : null;
}

/** Stops it as its switch does: the layer off, what it is set to kept, one undo. */
export const stopLongLayer = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = turnOffAll(photo, DENOISE_TOOL);
    if (!edit) triedHeld();
    return edit;
  });
