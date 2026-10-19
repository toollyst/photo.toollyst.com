import {
  type Area,
  type AreaOp,
  type AreaShape,
  MAX_AREA_PARTS,
  normalizeArea,
  normalizeAreaShape,
} from '@photo/engine';

import type { AreaChange } from './area';
import { maskStepOf } from './clip';
import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { isStepLocked } from './read';

/*
 * Lightroom's masks as edits: a layer's mask made of an area (`mask:
 * 'area'`, its `maskSelection`) whose parts are added, taken away or
 * intersected: brush strokes, linear and radial gradients, shapes, color
 * and tone ranges, the subject. It stays shapes, never pixels: the worker
 * draws it from the picture under the layer whenever that changes. A
 * layer's shape can't be part of it (that needs the layer drawn alone), and
 * shapes that look at the picture look at the layer's own. One undo each.
 */

const LABELS: Record<AreaChange, string> = {
  replace: 'Mask',
  add: 'Add to mask',
  subtract: 'Subtract from mask',
  intersect: 'Intersect mask',
};

/** The live mask of a layer (a step, or a layer by its group id); null for none. */
export function liveMaskOf(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): Area | null {
  const step = maskStepOf(photo, id);
  return step?.values.mask === 'area'
    ? normalizeArea(step.values.maskSelection)
    : null;
}

/** A shape as a live mask keeps it: not where it was sampled; null when it can't be one. */
function liveShape(shape: AreaShape): AreaShape | null {
  if (shape.kind === 'layer') return null;
  const {
    from: _from,
    upTo: _upTo,
    ...rest
  } = shape as AreaShape & {
    from?: string;
    upTo?: string;
  };
  return normalizeAreaShape(rest);
}

/** The step's values with `area` as its live mask, or none. */
function withMask(
  photo: PhotoDocument,
  step: Step,
  area: Area | null,
  label: string,
): Edit<string> {
  const was = step.values.mask === 'area';
  const values = area
    ? {
        ...step.values,
        mask: 'area',
        maskSelection: area,
        // A mask of another kind had its own soft edge and inversion.
        ...(was ? {} : { maskFeather: 0, maskInvert: false }),
      }
    : { ...step.values, mask: 'none', maskSelection: null };
  return {
    label,
    steps: photo.steps.map((each) =>
      each.id === step.id ? { ...each, values } : each,
    ),
    selection: photo.selection,
    result: step.id,
  };
}

/** The layer to mask, when it can take one and isn't locked. */
function target(photo: PhotoDocument, id: string): Step | null {
  const step = maskStepOf(photo, id);
  return step && !isStepLocked(photo, step) ? step : null;
}

/**
 * A shape put into a layer's live mask: in place of it (`replace`), or
 * added, taken away or intersected with what it has (a mask of another
 * kind is replaced). A mask softened or inverted as a whole is kept whole
 * inside, so the shape works on what showed. Null when it can't (no such
 * layer, a layer's shape, taking from or intersecting with no mask). The
 * result is the masked step's id.
 */
export function maskShape(
  photo: PhotoDocument,
  id: string,
  shape: AreaShape,
  change: AreaChange = 'add',
): Edit<string> | null {
  const step = target(photo, id);
  const normal = liveShape(shape);
  if (!step || !normal) return null;
  const now = liveMaskOf(photo, step.id);
  if (!now && change !== 'replace' && change !== 'add') return null;
  let parts: Area['parts'];
  if (!now || change === 'replace') parts = [{ op: 'add', shape: normal }];
  else if (
    now.feather > 0 ||
    now.invert ||
    now.modify?.length ||
    now.parts.length >= MAX_AREA_PARTS
  ) {
    parts = [
      { op: 'add', shape: { kind: 'area', area: now } },
      { op: change, shape: normal },
    ];
  } else parts = [...now.parts, { op: change, shape: normal }];
  const area = normalizeArea({ parts, feather: 0, invert: false });
  return area ? withMask(photo, step, area, LABELS[change]) : null;
}

/**
 * A part of a layer's live mask changed (how it combines, or its shape: a
 * gradient dragged, a range widened) or, with null, taken out; the mask
 * goes when nothing is left. Changes of one part close together are one
 * undo. Null when there is no such part or nothing changes.
 */
export function changeMaskPart(
  photo: PhotoDocument,
  id: string,
  index: number,
  change: { op?: AreaOp; shape?: AreaShape } | null,
): Edit<string> | null {
  const step = target(photo, id);
  const now = step ? liveMaskOf(photo, step.id) : null;
  if (!step || !now || !now.parts[index]) return null;
  const parts = [...now.parts];
  if (change) {
    const shape = change.shape ? liveShape(change.shape) : parts[index].shape;
    if (!shape) return null;
    parts[index] = { op: change.op ?? parts[index].op, shape };
  } else parts.splice(index, 1);
  const area = parts.length ? normalizeArea({ ...now, parts }) : null;
  if (JSON.stringify(area) === JSON.stringify(now)) return null;
  const edit = withMask(
    photo,
    step,
    area,
    change ? 'Change mask' : 'Remove from mask',
  );
  return change ? { ...edit, key: `mask-part:${step.id}:${index}` } : edit;
}

/**
 * The selection as a layer's live mask, kept as its shapes (Photoshop's
 * mask from a selection is pixels; this one is worked out again as the
 * picture changes). Null without a selection, or when none of it can be
 * live (a layer's shape alone).
 */
export function liveMaskFromSelection(
  photo: PhotoDocument,
  id: string,
): Edit<string> | null {
  const step = target(photo, id);
  if (!step || !photo.area) return null;
  const live = (area: Area): Area | null => {
    const parts = area.parts.flatMap(({ op, shape }) => {
      const kept =
        shape.kind === 'area'
          ? (() => {
              const inner = live(shape.area);
              return inner
                ? ({ kind: 'area', area: inner } as AreaShape)
                : null;
            })()
          : liveShape(shape);
      return kept ? [{ op, shape: kept }] : [];
    });
    return normalizeArea({ ...area, parts });
  };
  const area = live(photo.area);
  return area ? withMask(photo, step, area, 'Mask from selection') : null;
}
