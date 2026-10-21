import { FULL_PLACEMENT, type Placement } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument } from './document';
import { type Edit, mixValues, toolStep } from './edit';
import { copiesOf, renamedGroups } from './edits';
import { addLayer } from './layers';
import { BOARD_TOOL, groupSteps } from './read';
import { overriddenSteps, overridesOf } from './symbol-overrides';

export const INSTANCE_TOOL = 'layer:instance';

/**
 * A new layer on top drawing the layer `of` (a step or a layer's id) again,
 * as a symbol instance or a linked smart object: `placement` moves it from
 * where the original is (the whole picture: right over it). One undo; the
 * instance's step id. Null when there is no such layer.
 */
export function addInstance(
  photo: PhotoDocument,
  of: string,
  placement?: Placement,
): Edit<string> | null {
  const exists =
    photo.steps.some((step) => step.id === of) || !!photo.groups[of];
  if (!exists) return null;
  return addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: INSTANCE_TOOL,
      values: { of, ...(placement ? { placement } : {}) },
      name: 'Instance',
    },
    [],
  );
}

/**
 * Illustrator's Break Link to Symbol (and a smart object's contents taken
 * out): the instance `stepId` replaced by a copy of what it drew, on a
 * layer of its own in its place carrying the instance's placement,
 * opacity, blend and mask, so nothing moves. The copy is shown (an
 * instance draws its original hidden or not) and no longer follows the
 * original. One undo; the new layer's id. Null when it is no instance or
 * its original is gone.
 */
export function breakInstance(
  photo: PhotoDocument,
  stepId: string,
): Edit<string> | null {
  const index = photo.steps.findIndex((step) => step.id === stepId);
  const instance = photo.steps[index];
  const board = getTool(BOARD_TOOL);
  if (!instance || instance.toolId !== INSTANCE_TOOL || !board) return null;
  const of = String(instance.values.of ?? '');
  const group = photo.groups[of];
  // As this instance draws it: its overrides kept in the copy.
  const original = overriddenSteps(
    group
      ? groupSteps(photo, of)
      : photo.steps.filter((step) => step.id === of),
    overridesOf(instance),
  );
  if (!original.length) return null;
  const boardId = crypto.randomUUID();
  const ids = new Map<string, string>(group ? [[of, crypto.randomUUID()]] : []);
  const copies = copiesOf(original, ids).map((step) =>
    group ? step : { ...step, enabled: true, groupId: boardId },
  );
  const copiedGroups = group ? renamedGroups(photo.groups, ids, true) : {};
  if (group) {
    const top = ids.get(of) as string;
    copiedGroups[top] = {
      ...copiedGroups[top],
      enabled: true,
      parent: boardId,
    };
  }
  const placement =
    (instance.values.placement as Placement | undefined) ?? FULL_PLACEMENT;
  const own = toolStep(
    board,
    { ...mixValues(instance.values), placement },
    [],
    boardId,
  );
  const steps = [...photo.steps];
  steps.splice(index, 1, own, ...copies);
  const parent = instance.groupId;
  const name = group?.name ?? getTool(original[0].toolId)?.name ?? 'Layer';
  return {
    label: 'Break link to symbol',
    steps,
    groups: {
      ...photo.groups,
      ...copiedGroups,
      [boardId]: {
        id: boardId,
        name,
        enabled: true,
        board: true,
        ...(parent && photo.groups[parent]?.board ? { parent } : {}),
      },
    },
    selection: { kind: 'group', groupId: boardId },
    result: boardId,
  };
}
