import {
  type PaintedOn,
  type PhotoDocument,
  selectedThing,
  strokesOf,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { layerKindOf, type Stroke } from '@photo/engine';
import { create } from 'zustand';

import { isPaintTool, type PaintTool } from './settings';

/*
 * The stroke whose marks are on the photo: the one just painted, or one
 * pressed. Where it copies from is moved by them.
 */

const usePicked = create<Readonly<Record<string, PaintedOn | undefined>>>(
  () => ({}),
);

export const pickStroke = (photoId: string, on: PaintedOn | null) =>
  usePicked.setState({ [photoId]: on ?? undefined });

/** A stroke of the photo, its layer's kind with it. */
export type PickedStroke = { on: PaintedOn; stroke: Stroke; kind: PaintTool };

export function strokeAt(
  photo: PhotoDocument,
  on: PaintedOn | undefined,
): PickedStroke | null {
  const step = on && photo.steps.find(({ id }) => id === on.stepId);
  const kind = step && layerKindOf(step.toolId);
  const stroke = step && strokesOf(step)[on.index];
  return stroke && kind && isPaintTool(kind) && !stroke.erase
    ? { on, stroke, kind }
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
