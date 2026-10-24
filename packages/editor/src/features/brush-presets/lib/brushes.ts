import { defineBrushFlow, removeBrush, saveBrush } from '@photo/doc';
import type { Brush } from '@photo/engine';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Photoshop's Brushes panel and Edit › Define Brush Preset: brushes kept by
 * name in the photo's library, to paint with (`paintStroke`'s brush). Each
 * one undo.
 */

const store = () => usePhotoStore.getState();

/**
 * Define Brush Preset: layer `from` alone (a step or a layer's group id),
 * or what shows (inside the selection when there is one), made a brush's
 * sampled tip and kept by `name`. The brush's id.
 */
export async function defineBrush(
  photoId: string,
  options: { from?: string; name?: string; brush?: Brush } = {},
): Promise<FlowOutcome<string>> {
  const photo = store().photos[photoId];
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await defineBrushFlow(photo, options, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome;
}

/** A brush kept by name, or the one with `id` changed; its id, or null. */
export function saveBrushPreset(
  photoId: string,
  preset: { id?: string; name?: string; brush: Brush },
): string | null {
  return store().edit(photoId, (photo) => saveBrush(photo, preset)) ?? null;
}

/** A brush taken out of the photo's library; whether it was there. */
export function deleteBrushPreset(photoId: string, id: string): boolean {
  return store().edit(photoId, (photo) => removeBrush(photo, id)) === id;
}
