import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { nextLayerName } from '../layers/layers';
import { maskStepOf } from '../mask/clip';
import { BOARD_TOOL, zoneSpans } from '../read';
import { type Baked, bitmapStep } from '../retouch/bake';
import { type AreaMask, maskValues } from './area';

/*
 * Where a refined selection goes (Select and Mask's Output To): the mask of
 * a layer (`maskWithArea`), what shows on a layer of its own with the
 * selection as its mask, or only the old background's color taken from
 * along its edge. One undo each.
 */

/** The layer that takes the old background's color from along its mask's edge. */
const CLEAN_TOOL = 'layer:decontaminate';

/** The layer selected, as `featureTargets` says it. */
type Selected = { id: string; groupId?: string };

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

const isMasked = (step: Step | null) =>
  typeof step?.values.mask === 'string' && step.values.mask !== 'none';

/** The step whose mask cuts a layer: the thing's own, else that of the layer it is alone on; null when it has none. */
export function maskedStepOf(
  photo: Layers,
  { id, groupId }: Selected,
): Step | null {
  const own = maskStepOf(photo, id);
  if (isMasked(own)) return own;
  const whole = groupId ? maskStepOf(photo, groupId) : null;
  return isMasked(whole) ? whole : null;
}

/** What a layer's mask is put on (`maskWithArea`'s id): where it has one already, else itself; null when it can hold none. */
export function maskIdOf(photo: Layers, layer: Selected): string | null {
  const { id, groupId } = layer;
  const masked = maskedStepOf(photo, layer);
  if (masked && groupId && masked.groupId === groupId && masked.id !== id) {
    return groupId;
  }
  return maskStepOf(photo, id) ? id : null;
}

/**
 * What shows (`baked` from a stamp's plan) on a new layer on top, cut by the
 * selection as that layer's mask, with the color it loses along its edge:
 * all of the picture is there to be shown again. The result is its Pixels
 * step's id.
 */
export function maskedLayer(
  photo: PhotoDocument,
  {
    baked,
    mask,
    decontaminate = 0,
  }: {
    baked: Pick<Baked, 'assetId' | 'placement'>;
    mask: AreaMask;
    decontaminate?: number;
  },
): Edit<string> | null {
  const board = getTool(BOARD_TOOL);
  const groupId = crypto.randomUUID();
  const pixels = bitmapStep(baked, groupId);
  if (!board || !pixels) return null;
  const own = toolStep(
    board,
    {
      ...maskValues(mask),
      ...(decontaminate ? { maskDecontaminate: decontaminate } : {}),
    },
    [],
    groupId,
  );
  const steps = [...photo.steps];
  steps.splice(zoneSpans(photo).layer[1], 0, own, pixels);
  return {
    label: 'New layer from selection',
    steps,
    groups: {
      ...photo.groups,
      [groupId]: {
        id: groupId,
        name: nextLayerName(photo),
        enabled: true,
        board: true,
      },
    },
    selection: { kind: 'step', stepId: pixels.id },
    result: pixels.id,
  };
}

/** How much color `cleanEdge` takes when none is said: at 0 it would do nothing. */
export const CLEAN_ALL = 100;

/**
 * Takes the old background's color from along the selection's edge, on top
 * of what shows and no more: the photo stays whole. By `amount` (0–100), or
 * all of it at 0. The result is the new step's id.
 */
export function cleanEdge(
  photo: PhotoDocument,
  { mask, amount = 0 }: { mask: AreaMask; amount?: number },
): Edit<string> | null {
  const tool = getTool(CLEAN_TOOL);
  if (!tool) return null;
  const step = toolStep(
    tool,
    { ...maskValues(mask), amount: amount || CLEAN_ALL },
    [],
  );
  const steps = [...photo.steps];
  steps.splice(zoneSpans(photo).layer[1], 0, step);
  return {
    label: 'Decontaminate colors',
    steps,
    selection: { kind: 'step', stepId: step.id },
    result: step.id,
  };
}
