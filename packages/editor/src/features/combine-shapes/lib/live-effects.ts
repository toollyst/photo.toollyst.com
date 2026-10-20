import {
  type EffectsChange,
  editEffects,
  envelopeDistort,
  expandAppearance,
  type PuppetPin,
  puppetWarp,
} from '@photo/doc';
import type { Envelope, PuppetMode } from '@photo/engine';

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
 * Illustrator's Puppet Warp on shapes and paths (`ids`, or layers for
 * those on them): pins on the picture (0–1), some moved, bend them as one,
 * still vector; null pins take it off. The steps bent, or null when none
 * took it.
 */
export function puppetWarpShapes(
  photoId: string,
  ids: string[],
  pins: PuppetPin[] | null,
  mode?: PuppetMode,
): string[] | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        puppetWarp(photo, ids, pins, layerFrame(photo), mode),
      ) ?? null
  );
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
