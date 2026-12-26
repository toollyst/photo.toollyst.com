import {
  copiesElsewhere,
  type PaintedOn,
  type PhotoDocument,
  selectedThing,
  strokesOf,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { layerKindOf, type PlaneEdges, type Stroke } from '@photo/engine';
import { create } from 'zustand';

import { planeIn } from './plane';
import { isPaintTool, type PaintTool, useRetouch } from './settings';

/*
 * The stroke whose marks are on the photo: the one just painted, or one
 * pressed. Where it copies from is moved by them.
 */

const usePicked = create<Readonly<Record<string, PaintedOn | undefined>>>(
  () => ({}),
);

/** `painted`: it was just painted, and the brush goes on as it is; one that is pressed is what is changed then. */
export function pickStroke(
  photoId: string,
  on: PaintedOn | null,
  painted = false,
) {
  usePicked.setState({ [photoId]: on ?? undefined });
  useRetouch.setState({ scope: on && !painted ? 'this' : 'next' });
}

/** A stroke of the photo, its layer's kind with it, and how that copies: along a plane, from another photo. */
export type PickedStroke = {
  on: PaintedOn;
  stroke: Stroke;
  kind: PaintTool;
  plane?: PlaneEdges;
  elsewhere: boolean;
};

export function strokeAt(
  photo: PhotoDocument,
  on: PaintedOn | undefined,
): PickedStroke | null {
  const step = on && photo.steps.find(({ id }) => id === on.stepId);
  const kind = step && layerKindOf(step.toolId);
  const stroke = step && strokesOf(step)[on.index];
  return stroke && kind && isPaintTool(kind) && !stroke.erase
    ? {
        on,
        stroke,
        kind,
        plane: planeIn(step),
        elsewhere: copiesElsewhere(step.values),
      }
    : null;
}

export const usePickedStroke = (
  photo: PhotoDocument & { id: string },
): PickedStroke | null =>
  strokeAt(
    photo,
    usePicked((s) => s[photo.id]),
  );

/** The same for a press or a key. */
export const pickedNow = (photoId: string): PickedStroke | null => {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo ? strokeAt(photo, usePicked.getState()[photoId]) : null;
};

/** The stroke the brush's lines change: the one picked, when it is that they are set to. */
export const useChangedStroke = (
  photo: PhotoDocument & { id: string },
  tool: PaintTool,
): PickedStroke | null => {
  const picked = usePickedStroke(photo);
  const scope = useRetouch((s) => s.scope);
  return scope === 'this' && picked?.kind === tool ? picked : null;
};

/** The retouching layer picked in the list, whose strokes show without a tool. */
export function pickedLayer(photo: PhotoDocument) {
  const step = selectedThing(photo);
  const kind = step && layerKindOf(step.toolId);
  return step && kind && isPaintTool(kind) ? { step, kind } : null;
}

// Undo, or a stroke before it gone: which stroke it was isn't told by its number any more.
usePhotoStore.subscribe(({ photos }, before) => {
  if (photos === before.photos) return;
  for (const [id, on] of Object.entries(usePicked.getState())) {
    if (!on) continue;
    const [now, was] = [photos[id], before.photos[id]];
    if (now === was) continue;
    const count = (photo: typeof now) => {
      const step = photo?.steps.find((each) => each.id === on.stepId);
      return step ? strokesOf(step).length : 0;
    };
    if (count(now) < count(was)) usePicked.setState({ [id]: undefined });
  }
});
