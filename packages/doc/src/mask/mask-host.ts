import {
  type Area,
  type AreaShape,
  type FormValues,
  getLayerSpec,
  layerKindOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { selectionOf } from '../area/area';
import { maskOnOf } from '../area/area-uses';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { ownStep } from '../photo/own-steps';
import {
  BOARD_TOOL,
  boardOf,
  onlyThingOn,
  ownStepOf,
  selectedThing,
  stepOf,
  stepZone,
} from '../read';
import { maskStepOf } from './clip';
import {
  CUTOUT_TOOL,
  keepsMask,
  type MaskNow,
  maskArea,
  maskEdit,
  maskNow,
  withPart,
} from './mask-parts';

/*
 * What a layer's mask is put on. Most hold one themselves; one that says by
 * itself where it is (a blur, a mosaic) goes on an adjustment layer whose
 * mask it is, alone there, as one laid on a selection does (`layMasked`).
 */

const specOf = (step: Step) => getLayerSpec(layerKindOf(step.toolId) ?? '');

/** Whether a layer can be masked, by its own mask or on a layer that has one, so that part of it is hidden. */
export function takesMaskTool(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
): boolean {
  const spec = specOf(step);
  return (
    spec?.role === 'pixel' &&
    !spec.maskIsInput &&
    (stepZone(step) === 'layer' || !!maskStepOf(photo, step.id))
  );
}

/** The adjustment layer a step without a mask of its own is alone on, whose mask is its. */
const hostOf = (photo: PhotoDocument, step: Step): string | null => {
  const board = boardOf(photo, step);
  return board?.adjusts && onlyThingOn(photo, board.id)?.id === step.id
    ? board.id
    : null;
};

/**
 * The photo with layer `id` where it can be masked, and whose mask that is:
 * as it is for one that has a mask of its own, or is alone on a layer that
 * has. Null for one that can't be.
 */
export function maskHost(
  photo: PhotoDocument,
  id: string,
): { photo: PhotoDocument; id: string } | null {
  if (maskStepOf(photo, id)) return { photo, id };
  const at = photo.steps.findIndex((step) => step.id === id);
  const step = photo.steps[at];
  const board = getTool(BOARD_TOOL);
  if (!step || !board || !takesMaskTool(photo, step)) return null;
  const host = hostOf(photo, step);
  if (host) return { photo, id: host };
  const groupId = crypto.randomUUID();
  const { groupId: parent, photoSide: _, ...rest } = step;
  const steps = [...photo.steps];
  steps.splice(at, 1, toolStep(board, {}, [], groupId), { ...rest, groupId });
  return {
    id: groupId,
    photo: {
      ...photo,
      steps,
      groups: {
        ...photo.groups,
        [groupId]: {
          id: groupId,
          enabled: true,
          name: getTool(step.toolId)?.name ?? '',
          board: true,
          adjusts: true,
          ...(parent && photo.groups[parent] ? { parent } : {}),
        },
      },
    },
  };
}

const hasMask = (photo: PhotoDocument, id: string): boolean => {
  const mask = maskNow(photo, id);
  return mask === 'brightness' || (!!mask && mask.is !== 'none');
};

/**
 * Whose mask the layers' list shows on a layer's row (`id`: a step, or a
 * layer by its group id), and the mask tool changes: that of the only thing
 * on it, or, where only the layer has one, that. A step or a group; one
 * without a place for it yet (a blur) as itself. Null for one that can't be
 * masked: the photo, one whose mask says something else.
 */
export function layerMaskId(photo: PhotoDocument, id: string): string | null {
  const found = stepOf(photo, id) ?? ownStepOf(photo, id);
  if (!found) return null;
  const layer = found.toolId === BOARD_TOOL ? found.groupId : undefined;
  const step = (layer && onlyThingOn(photo, layer)) || found;
  const spec = specOf(step);
  if (spec?.maskIsInput || !takesMaskTool(photo, step)) return null;
  const own = maskOnOf(photo, step) ?? step.id;
  const board =
    step.groupId && onlyThingOn(photo, step.groupId) === step
      ? step.groupId
      : null;
  return board && !hasMask(photo, own) && hasMask(photo, board) ? board : own;
}

/** The layer selected whose mask the mask tool changes: of the photo itself, its cutout. Null for none. */
export function maskTarget(photo: PhotoDocument): string | null {
  const step = selectedThing(photo);
  if (step) return layerMaskId(photo, step.id);
  const cutout = step === null && ownStep(photo, CUTOUT_TOOL);
  return cutout ? layerMaskId(photo, cutout.id) : null;
}

/** What a cutout keeps by its model, as the first of its parts: with it a mask it had none of can be changed. */
export type MaskStart = { shape: AreaShape; more: FormValues };

/** The mask of a layer where it can be changed: on a layer of its own for one that holds none, a model's cutout from what it cuts by (`start`). Null for one that can't be. */
export function openedMask(
  photo: PhotoDocument,
  id: string,
  start?: MaskStart | null,
): {
  photo: PhotoDocument;
  id: string;
  mask: MaskNow;
  more?: FormValues;
} | null {
  const host = maskHost(photo, id);
  const mask = host && maskNow(host.photo, host.id);
  if (!host || !mask || mask === 'brightness') return null;
  if (mask.is !== 'model') return { ...host, mask };
  return start
    ? {
        ...host,
        mask: withPart(mask, 'add', start.shape),
        more: start.more,
      }
    : null;
}

/**
 * Changes a layer's mask (`change`; null: nothing to change) as one edit,
 * wherever it is kept; the result is whose mask it is from then on: a blur's
 * is that of the layer it goes on. Null for one that can't be, or is locked.
 */
export function changeMask(
  photo: PhotoDocument,
  id: string,
  change: (mask: MaskNow) => MaskNow | null,
  label: string,
  { key, start }: { key?: string; start?: MaskStart | null } = {},
): Edit<string> | null {
  const open = openedMask(photo, id, start);
  const next = open && change(open.mask);
  const edit =
    open && next && maskEdit(open.photo, next, label, { key, more: open.more });
  return edit
    ? {
        ...edit,
        ...(open.photo === photo ? {} : { groups: open.photo.groups }),
        result: open.id,
      }
    : null;
}

/** The mask selected, as it shows: in place of the selection; `drawn`: as the pixels it came to. Null when there is none. */
export function selectMask(
  photo: PhotoDocument,
  id: string,
  start?: MaskStart | null,
  drawn?: AreaShape | null,
): Edit<true> | null {
  const mask = openedMask(photo, id, start)?.mask;
  if (!mask) return null;
  const area: Area | null = drawn
    ? { parts: [{ op: 'add', shape: drawn }], feather: 0, invert: false }
    : maskArea(mask);
  return area
    ? {
        label: 'Select mask',
        steps: photo.steps,
        selection: photo.selection,
        area: selectionOf(photo, mask.stepId, area),
        result: true,
      }
    : null;
}

/** The photo as it would be without a layer's mask, all of that layer there; without a cutout, all of the photo. Null when there is no such layer. */
export function withoutMask(
  photo: PhotoDocument,
  id: string,
): Pick<PhotoDocument, 'steps' | 'groups'> | null {
  const stepId = maskStepOf(photo, id)?.id;
  const { steps, groups } = photo;
  if (!stepId) {
    return steps.some((step) => step.id === id) ? { steps, groups } : null;
  }
  return {
    groups,
    steps: steps.map((step) => {
      if (step.id !== stepId) return step;
      if (keepsMask(step)) return { ...step, values: {}, enabled: false };
      const values = Object.fromEntries(
        Object.entries(step.values).filter(([key]) => !key.startsWith('mask')),
      );
      return { ...step, values: { ...values, mask: 'none' } };
    }),
  };
}

/** The same for each of several layers; those that can't be masked are left out. */
export function hostedMasks(
  photo: PhotoDocument,
  ids: readonly string[],
): { photo: PhotoDocument; ids: string[] } {
  let now = photo;
  const hosts: string[] = [];
  for (const id of ids) {
    const host = maskHost(now, id);
    if (!host) continue;
    now = host.photo;
    hosts.push(host.id);
  }
  return { photo: now, ids: hosts };
}
