import { getLayerSpec, layerKindOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { maskStepOf } from './clip';
import type { PhotoDocument, Step } from './document';
import { toolStep } from './edit';
import { BOARD_TOOL, boardOf, onlyThingOn, stepZone } from './read';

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
