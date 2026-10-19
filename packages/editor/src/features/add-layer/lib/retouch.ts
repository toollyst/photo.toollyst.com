import {
  type AreaMask,
  addRetouch,
  addStrokes,
  contentAwareFill,
  type PatchMode,
  patchArea,
  type RetouchKind,
} from '@photo/doc';
import type { FormValues, Stroke } from '@photo/engine';
import { type Photo, usePhotoStore } from '../../../entities/photo';

/*
 * Retouching for the screens to come (no screen offers it yet): a brush
 * stroke of the clone stamp, healing brush or dodge and burn, removing
 * what is in an area, and patching or moving it. The edits are doc's; agents make the same
 * through the `retouch` tool.
 */

/**
 * A retouching stroke (0–1 points; `from` for the clone stamp and the
 * healing brush, left out for spot healing): onto the selected retouching
 * layer of that kind as its own undo, or as a new layer of that kind with
 * `values` (e.g. `{ mode: 'burn' }`). Returns the layer's step id.
 */
export function retouchStroke(
  photo: Photo,
  kind: Exclude<RetouchKind, 'inpaint' | 'patch'>,
  stroke: Stroke,
  values?: FormValues,
): string | null {
  const store = usePhotoStore.getState();
  const { selection } = photo;
  const selected =
    selection.kind === 'step'
      ? photo.steps.find((step) => step.id === selection.stepId)
      : undefined;
  if (selected?.toolId === `layer:${kind}`) {
    store.edit(photo.id, (current) =>
      addStrokes(current, selected.id, [stroke]),
    );
    return selected.id;
  }
  if (stroke.erase) return null;
  return (
    store.edit(photo.id, (current, others) =>
      addRetouch(current, { kind, values, strokes: [stroke] }, others),
    ) ?? null
  );
}

/**
 * Removes what is in `area` (a box, brush strokes or a mask) with the
 * remove model, or fills it from the texture around it, as a content-aware
 * fill layer. Returns its step id.
 */
export const removeArea = (
  photo: Photo,
  area: AreaMask,
  fill: 'model' | 'texture' = 'model',
): string | null =>
  usePhotoStore
    .getState()
    .edit(photo.id, (current, others) =>
      contentAwareFill(current, area, others, { fill }),
    ) ?? null;

/**
 * Photoshop's Patch tool and Content-Aware Move: `area` covered with the
 * picture `by` away (patch), or what is in it moved (move) or copied
 * (extend) `by` away, matched to where it lands. `by` is in % of the
 * picture's shorter side. Returns the patch layer's step id.
 */
export const patchPhotoArea = (
  photo: Photo,
  area: AreaMask,
  options: {
    mode: PatchMode;
    by: { x: number; y: number };
    adapt?: 'heal' | 'copy';
  },
): string | null =>
  usePhotoStore
    .getState()
    .edit(photo.id, (current, others) =>
      patchArea(current, area, options, others),
    ) ?? null;
