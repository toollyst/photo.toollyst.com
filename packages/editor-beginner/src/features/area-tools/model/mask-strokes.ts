import type { MaskStroke } from '@photo/doc';
import {
  maskHeld,
  maskOfLayer,
  paintMask,
  stepMade,
  usePhotoStore,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { create } from 'zustand';

import { touchMask } from './mask-tool';

/*
 * The strokes of the mask tool that the photo doesn't show yet: the one
 * under the hand, and those just painted, until its picture has them.
 */

type Strokes = {
  live: MaskStroke | null;
  fresh: readonly MaskStroke[];
};

export const useMaskStrokes = create<Strokes>(() => ({
  live: null,
  fresh: [],
}));

/** A stroke as it is painted on what shows. */
export const asPainted = ({ hide, ...stroke }: MaskStroke): Stroke => ({
  ...stroke,
  erase: hide,
});

/** Frames the stage takes to show a picture that was just made. */
const SHOWN_IN = 3;

/** Puts a stroke on the mask held; it is seen as it was painted until the photo shows it. */
export async function strokeMask(photoId: string, stroke: MaskStroke) {
  touchMask();
  useMaskStrokes.setState(({ fresh }) => ({
    live: null,
    fresh: [...fresh, stroke],
  }));
  paintMask(photoId, stroke);
  const hold = maskHeld(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  const mask = hold && photo && maskOfLayer(photo, hold.id);
  try {
    if (mask) await stepMade(photoId, mask.stepId);
    for (let i = 0; i < SHOWN_IN; i++) {
      await new Promise((next) => requestAnimationFrame(next));
    }
  } finally {
    useMaskStrokes.setState(({ fresh }) => ({
      fresh: fresh.filter((each) => each !== stroke),
    }));
  }
}
