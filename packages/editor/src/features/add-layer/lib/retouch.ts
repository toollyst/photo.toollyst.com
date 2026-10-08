import type { FormValues, Stroke } from '@photo/engine';
import {
  type AreaMask,
  addRetouch,
  addStrokes,
  contentAwareFill,
  type RetouchKind,
} from '@photo/engine-director';
import { type Photo, usePhotoStore } from '../../../entities/photo';

/*
 * Retouching for the screens to come (no screen offers it yet): a brush
 * stroke of the clone stamp, healing brush or dodge and burn, and removing
 * what is in an area. The edits are engine-director's; agents make the same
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
  kind: Exclude<RetouchKind, 'inpaint'>,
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
