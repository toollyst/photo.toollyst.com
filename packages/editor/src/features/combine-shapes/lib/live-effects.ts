import {
  type EffectsChange,
  editEffects,
  envelopeDistort,
  expandAppearance,
} from '@photo/doc';
import type { Envelope } from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';

/*
 * Illustrator's live effects, Envelope Distort and Expand Appearance on a
 * shape or path (an envelope on text too), for the screens that will offer
 * them (no button or key here yet) and the features' runner. Each is one of
 * doc's edits, one undo.
 */

/**
 * A shape's or path's live effects added, changed, duplicated, moved,
 * removed or cleared. The place of the effect it touched (−1 when
 * cleared), or null when nothing changed.
 */
export function changeEffects(
  photoId: string,
  stepId: string,
  change: EffectsChange,
): number | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => editEffects(photo, stepId, change)) ?? null
  );
}

/**
 * Bends a shape, path or text as a whole by a warp style or a mesh (text: a
 * style only), or takes the envelope off (null). False when nothing changed.
 */
export function bendWithEnvelope(
  photoId: string,
  stepId: string,
  envelope: Envelope | null,
): boolean {
  let changed = false;
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = envelopeDistort(photo, stepId, envelope);
    changed = !!edit;
    return edit;
  });
  return changed;
}

/**
 * Expand Appearance: a shape's or path's live effects, envelope and brush
 * baked into plain paths, one per copy. Their ids, bottom first, or null
 * when nothing was live or brushed.
 */
export function expandShape(photoId: string, stepId: string): string[] | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        expandAppearance(photo, stepId, layerFrame(photo)),
      ) ?? null
  );
}
