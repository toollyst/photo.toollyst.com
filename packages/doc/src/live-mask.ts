import {
  type Area,
  type AreaModify,
  type AreaOp,
  type AreaShape,
  newAreaModify,
  newAreaShape,
  normalizeArea,
  normalizeAreaShape,
  type Size,
} from '@photo/engine';

import { type AreaChange, cleanedBy, shortOf } from './area';
import { drawsOnTop } from './bake';
import { maskStepOf } from './clip';
import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { BOARD_TOOL, groupSteps, isStepLocked } from './read';

/*
 * Lightroom's masks as edits: a layer's mask made of an area (`mask:
 * 'area'`, its `maskSelection`) whose parts are added, taken away or
 * intersected: brush strokes, linear and radial gradients, shapes, color
 * and tone ranges, the subject. It stays shapes, never pixels: the worker
 * draws it from the picture under the layer whenever that changes. Shapes
 * and changes that look at the picture (the subject, an object, a color …)
 * look at what the layer draws when it draws something of its own (`from`
 * its step: Photoshop's Object Selection and Select Subject on the current
 * layer), else, or when asked (`sampleAll`, Photoshop's Sample All Layers),
 * at what shows under it, or at one other layer when they name it. Another
 * layer's shape, and what another layer draws, are that layer drawn alone
 * whenever it changes (the worker's `MaskSources.clip`, RT-44): where
 * Photoshop bakes a mask from a selection, this one follows, and can still
 * be rasterized. A layer deleted later is the step's error. One undo each.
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

/**
 * Whether a layer draws something of its own for its mask to look at: a
 * thing (text, an image …), or a layer with things on it.
 */
function drawsOwn(photo: PhotoDocument, step: Step): boolean {
  if (step.toolId !== BOARD_TOOL) return drawsOnTop(step);
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  return (
    !!group?.board &&
    !group.adjusts &&
    groupSteps(photo, group.id).some(
      (each) => each.id !== step.id && drawsOnTop(each),
    )
  );
}

/** Whether `id` names a layer of the photo: a step, or a layer by its group id. */
const isLayer = (photo: PhotoDocument, id: string) =>
  photo.steps.some((each) => each.id === id) || !!photo.groups[id]?.board;

/**
 * What a shape or change in `step`'s live mask looks at: the layer's own
 * drawing (`from` its step) when it names the layer, another layer as it
 * names it, else what shows under it; never where it was sampled (`upTo`):
 * it looks at what is there now. Null when it names a layer that isn't.
 */
function liveSampled<T extends object>(
  photo: PhotoDocument,
  step: Step,
  value: T,
): (Omit<T, 'from' | 'upTo'> & { from?: string }) | null {
  const {
    from,
    upTo: _upTo,
    ...rest
  } = value as T & {
    from?: string;
    upTo?: string;
  };
  if (!from) return rest;
  if (maskStepOf(photo, from)?.id === step.id)
    return { ...rest, from: step.id };
  return isLayer(photo, from) ? { ...rest, from } : null;
}

/**
 * A shape as a live mask keeps it (`liveSampled`); another layer's shape
 * as it is. Null when it can't be one: the layer's own shape, a layer that
 * isn't there.
 */
function liveShape(
  photo: PhotoDocument,
  step: Step,
  shape: AreaShape,
): AreaShape | null {
  if (shape.kind === 'layer') {
    return isLayer(photo, shape.id) &&
      maskStepOf(photo, shape.id)?.id !== step.id
      ? shape
      : null;
  }
  const live = liveSampled(photo, step, shape);
  return live && normalizeAreaShape(live);
}

/**
 * A shape or change given for `step`'s mask, looking at what the layer
 * draws unless it says (`from`), or `sampleAll` asks for what shows under it.
 */
function asked<T extends object>(
  photo: PhotoDocument,
  step: Step,
  value: T,
  sampleAll: boolean,
): T {
  const { from, ...rest } = value as T & { from?: string };
  if (sampleAll) return rest as T;
  return from === undefined && drawsOwn(photo, step)
    ? ({ ...rest, from: step.id } as T)
    : value;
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
 * inside, so the shape works on what showed. What it looks at: what the
 * layer draws, unless it says or `sampleAll` (see above). Null when it
 * can't (no such layer, a layer's shape, taking from or intersecting with
 * no mask). The result is the masked step's id.
 */
export function maskShape(
  photo: PhotoDocument,
  id: string,
  shape: AreaShape,
  change: AreaChange = 'add',
  { sampleAll = false }: { sampleAll?: boolean } = {},
): Edit<string> | null {
  const step = target(photo, id);
  const given = newAreaShape(shape);
  const normal =
    step && given
      ? liveShape(photo, step, asked(photo, step, given, sampleAll))
      : null;
  if (!step || !normal) return null;
  const now = liveMaskOf(photo, step.id);
  if (!now && change !== 'replace' && change !== 'add') return null;
  let parts: Area['parts'];
  if (!now || change === 'replace') parts = [{ op: 'add', shape: normal }];
  else if (now.feather > 0 || now.invert || now.modify?.length) {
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
  if (!step || !now?.parts[index]) return null;
  const parts = [...now.parts];
  if (change) {
    const shape = change.shape
      ? liveShape(photo, step, change.shape)
      : parts[index].shape;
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

const MODIFY_LABELS: Record<AreaModify['kind'], string> = {
  expand: 'Expand mask',
  contract: 'Contract mask',
  border: 'Border mask',
  smooth: 'Smooth mask',
  grow: 'Grow mask',
  similar: 'Mask similar',
  refine: 'Refine mask edge',
  edge: 'Refine mask edge',
};

/**
 * A layer's live mask changed as a whole, as a selection is (Select ›
 * Modify, Grow, Similar, Select and Mask), after what changed it before;
 * `within` a box, only there: the edge along a roof refined with a small
 * radius, along a tree line with a large one. A mask already softened or
 * inverted (or changed as often as a mask keeps) is kept whole inside the
 * changed one. What the change looks at is what the layer draws, or what
 * shows under it (see above). Null without a live mask.
 */
export function modifyMask(
  photo: PhotoDocument,
  id: string,
  change: AreaModify,
  frame?: Size,
): Edit<string> | null {
  const step = target(photo, id);
  const now = step ? liveMaskOf(photo, step.id) : null;
  const normal = newAreaModify(change, shortOf(frame));
  if (!step || !now || !normal) return null;
  const live = liveSampled(
    photo,
    step,
    asked(photo, step, normal, false),
  ) as AreaModify | null;
  if (!live) return null;
  const whole = now.feather > 0 || now.invert;
  const area = normalizeArea(
    whole
      ? {
          parts: [{ op: 'add', shape: { kind: 'area', area: now } }],
          feather: 0,
          invert: false,
          modify: [live],
        }
      : { ...now, modify: [...(now.modify ?? []), live] },
  );
  return area ? withMask(photo, step, area, MODIFY_LABELS[normal.kind]) : null;
}

/**
 * The selection as a layer's live mask, kept as its shapes (Photoshop's
 * mask from a selection is pixels; this one is worked out again as the
 * picture and the layers it names change). Null without a selection, or
 * when a part of it can't be live (the layer's own shape, a layer that
 * isn't there): never a mask with a part left out.
 */
export function liveMaskFromSelection(
  photo: PhotoDocument,
  id: string,
): Edit<string> | null {
  const step = target(photo, id);
  if (!step || !photo.area) return null;
  const live = (area: Area): Area | null => {
    const parts: Area['parts'] = [];
    for (const { op, shape } of area.parts) {
      const kept =
        shape.kind === 'area' || shape.kind === 'moved'
          ? (() => {
              const inner = live(shape.area);
              return inner ? ({ ...shape, area: inner } as AreaShape) : null;
            })()
          : liveShape(photo, step, shape);
      if (!kept) return null;
      parts.push({ op, shape: kept });
    }
    const modify: AreaModify[] = [];
    for (const change of area.modify ?? []) {
      const kept = liveSampled(photo, step, change) as AreaModify | null;
      if (!kept) return null;
      modify.push(kept);
    }
    return normalizeArea({
      ...area,
      parts,
      ...(area.modify ? { modify } : {}),
    });
  };
  // The color it loses is the mask's own.
  const { decontaminate, ...selected } = photo.area;
  const area = live(selected);
  return area
    ? withMask(
        photo,
        {
          ...step,
          values: { ...step.values, ...cleanedBy(step, decontaminate) },
        },
        area,
        'Mask from selection',
      )
    : null;
}
