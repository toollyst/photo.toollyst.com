import {
  type FormValues,
  getLayerSpec,
  isMaskable,
  layerKindOf,
} from '@photo/engine';

import type { PhotoDocument, Step, StepGroup } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL, groupWithin, inGroup } from '../read';

/*
 * Clipping masks, as Photoshop's (⌥⌘G) and Illustrator's clip groups: a
 * layer shows only where another one draws. The clipped layer's mask is
 * `mask: 'layer'` naming the other one (`maskLayer`); the render worker draws
 * that one alone and uses what it draws (its alpha, opacity and own mask) as
 * the mask, so anything clips: text, shapes, paths, pictures, pixels, whole
 * layers. The one it clips by can be hidden and still clips.
 */

/** The step holding a layer's mask: a manual layer, or a layer's own step. */
export function maskStepOf(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): Step | null {
  const step = photo.steps.find((each) => each.id === id);
  if (step) {
    const kind = layerKindOf(step.toolId);
    const spec = kind ? getLayerSpec(kind) : undefined;
    return spec && isMaskable(spec) ? step : null;
  }
  if (!photo.groups[id]?.board) return null;
  return (
    photo.steps.find(
      (each) => each.groupId === id && each.toolId === BOARD_TOOL,
    ) ?? null
  );
}

/**
 * What a clip names: a layer by its group id (its own step stands for it),
 * anything else by its step id. Null when there is no such thing.
 */
export function clipSourceId(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): string | null {
  const step = photo.steps.find((each) => each.id === id);
  if (step) {
    return step.toolId === BOARD_TOOL && step.groupId ? step.groupId : step.id;
  }
  return photo.groups[id]?.board ? id : null;
}

/** What a layer is clipped by (its id as `clipSourceId` gives it), if anything. */
export function clippedBy(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): string | null {
  const step = maskStepOf(photo, id);
  const by = step?.values.maskLayer;
  return step?.values.mask === 'layer' && typeof by === 'string' && by
    ? (clipSourceId(photo, by) ?? by)
    : null;
}

/** The layers (mask steps' ids) clipped by `id`. */
export function clippedLayers(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): string[] {
  const source = clipSourceId(photo, id);
  if (!source) return [];
  return photo.steps
    .filter((step) => {
      const by = step.values.maskLayer;
      return (
        step.values.mask === 'layer' &&
        typeof by === 'string' &&
        clipSourceId(photo, by) === source
      );
    })
    .map((step) => step.id);
}

/** Whether `step` sits in what `source` names: it, or on that layer (or a layer in it). */
const within = (
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step,
  source: string,
) => step.id === source || inGroup(photo, step, source);

const withValues = (steps: Step[], changed: Map<string, FormValues>) =>
  steps.map((step) => {
    const values = changed.get(step.id);
    return values ? { ...step, values: { ...step.values, ...values } } : step;
  });

/**
 * Clips layers `ids` (steps, or layers' group ids) by `by`: each shows only
 * where `by` draws, with a hard edge. `hide` hides `by`, as an Illustrator
 * clip group's path draws nothing. Layers that can't hold a mask (a tool's
 * step), `by` itself and what is on `by` are left out. One undo; the result
 * is the ids of the steps now clipped. Null when nothing changed.
 */
export function clipTo(
  photo: PhotoDocument,
  {
    ids,
    by,
    hide = false,
    brightness = false,
  }: {
    ids: string[];
    by: string;
    hide?: boolean;
    /** An opacity mask: by how light the layer is, not only where it draws. */
    brightness?: boolean;
  },
): Edit<string[]> | null {
  const source = clipSourceId(photo, by);
  if (!source) return null;
  const changed = new Map<string, FormValues>();
  for (const id of ids) {
    const step = maskStepOf(photo, id);
    if (!step || within(photo, step, source) || changed.has(step.id)) continue;
    // A layer clipped by what is on it would clip by itself.
    if (step.toolId === BOARD_TOOL && clipSourceStepOn(photo, source, step)) {
      continue;
    }
    if (
      clippedBy(photo, step.id) === source &&
      (step.values.maskLuminance === true) === brightness
    ) {
      continue;
    }
    changed.set(step.id, {
      mask: 'layer',
      maskLayer: source,
      maskLuminance: brightness,
      maskFeather: 0,
      maskInvert: false,
    });
  }
  const group = photo.groups[source];
  const own = photo.steps.find((step) => step.id === source);
  const hiding =
    hide && (group ? group.enabled : own ? own.enabled : false) === true;
  if (!changed.size && !hiding) return null;
  const groups: Record<string, StepGroup> | undefined =
    hiding && group
      ? { ...photo.groups, [group.id]: { ...group, enabled: false } }
      : undefined;
  const steps = withValues(photo.steps, changed).map((step) =>
    hiding && !group && step.id === source ? { ...step, enabled: false } : step,
  );
  return {
    label: brightness ? 'Make opacity mask' : 'Create clipping mask',
    steps,
    ...(groups ? { groups } : {}),
    selection: photo.selection,
    result: [...changed.keys()],
  };
}

/**
 * Whether `source` is on the layer whose own step is `board`: a step on it
 * or on a layer in it, or a layer in it.
 */
const clipSourceStepOn = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  source: string,
  board: Step,
) =>
  !!board.groupId &&
  (photo.steps.some(
    (step) =>
      step.id === source && inGroup(photo, step, board.groupId as string),
  ) ||
    (!!photo.groups[source] && groupWithin(photo, source, board.groupId)));

/**
 * Releases clipping masks: of layers `ids` that are clipped, and of every
 * layer clipped by one of `ids`. They show again wherever they draw; a
 * hidden layer they were clipped by stays hidden. One undo; the result is
 * the ids of the steps released. Null when none was clipped.
 */
export function releaseClip(
  photo: PhotoDocument,
  ids: string[],
): Edit<string[]> | null {
  const released = new Set<string>();
  for (const id of ids) {
    const step = maskStepOf(photo, id);
    if (step?.values.mask === 'layer') released.add(step.id);
    for (const clipped of clippedLayers(photo, id)) released.add(clipped);
  }
  if (!released.size) return null;
  const off = { mask: 'none', maskLayer: '', maskLuminance: false };
  return {
    label: 'Release clipping mask',
    steps: withValues(
      photo.steps,
      new Map([...released].map((id) => [id, off])),
    ),
    selection: photo.selection,
    result: [...released],
  };
}
