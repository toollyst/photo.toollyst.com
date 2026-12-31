import {
  isDistorted,
  type Placement,
  type Size,
  sameData,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from './document';
import { placedBox } from './layers/align';
import type { BoardMove } from './layers/board-move';
import { placedMove, withMovedMasks } from './mask/linked-mask';
import { BOARD_TOOL, groupSteps, inGroup, onlyThingOn } from './read';

/*
 * A thing with corrections on its own layer is moved, sized and turned as
 * the one thing it is: what corrects a part of it stays on that part, so its
 * mask goes along, all of it, what was found in it too. So does what works on
 * a layer as it shows (`Step.onShown`) when that layer is moved or bent as one
 * picture.
 */

const isSame = (a: Placement, b: Placement) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** Whether a step corrects a thing it is on a layer with: not the thing, nor the layer's own step. */
export function followsThing(photo: PhotoDocument, step: Step): boolean {
  let id = step.groupId;
  while (id) {
    const thing = onlyThingOn(photo, id);
    if (thing) {
      return (
        thing.id !== step.id &&
        !(step.toolId === BOARD_TOOL && step.groupId === id)
      );
    }
    id = photo.groups[id]?.parent;
  }
  return false;
}

/** Where what is on a step's picture went with its box; null when that stayed. */
function moveOf(
  was: Step,
  step: Step,
  size?: Size,
  drawn?: ReadonlyMap<string, Placement>,
) {
  // A layer's box holds the part of its picture its `source` names.
  const board = step.toolId === BOARD_TOOL ? getTool(BOARD_TOOL) : undefined;
  const boxOf = (each: Step) =>
    board
      ? (valuesOf(board, each) as BoardMove)
      : { placement: placedBox(each)?.box, source: undefined };
  const [before, after] = [boxOf(was), boxOf(step)];
  const [from, to] = [before.placement, after.placement];
  if (!from || !to) return null;
  const parts =
    before.source && after.source
      ? ([before.source, after.source] as const)
      : undefined;
  return isSame(from, to) && (!parts || sameData(...parts))
    ? null
    : placedMove(
        (!isDistorted(from) && drawn?.get(step.id)) || from,
        to,
        size,
        parts,
      );
}

/**
 * `steps`, the photo's own after boxes among them moved, with what corrects a
 * moved thing moved the same. `drawn`: the box a picture fills by its shape,
 * of one that doesn't fill the box it has.
 */
export function followed(
  photo: PhotoDocument,
  steps: Step[],
  size?: Size,
  drawn?: ReadonlyMap<string, Placement>,
): Step[] {
  let next = steps;
  steps.forEach((step, index) => {
    const was = photo.steps[index];
    const { groupId } = step;
    if (step === was || was?.id !== step.id || !groupId) return;
    if (step.toolId === BOARD_TOOL) {
      const map = moveOf(was, step, size, drawn);
      if (!map) return;
      next = next.map((each, at) =>
        each.onShown && each.groupId === groupId && each === photo.steps[at]
          ? withMovedMasks(each, map, size, undefined, true)
          : each,
      );
      return;
    }
    if (onlyThingOn(photo, groupId)?.id !== step.id) return;
    if (groupSteps(photo, groupId).length < 3) return;
    const map = moveOf(was, step, size, drawn);
    if (!map) return;
    next = next.map((each) =>
      each.id !== step.id &&
      !each.onShown &&
      inGroup(photo, each, groupId) &&
      followsThing(photo, each)
        ? withMovedMasks(each, map, size, undefined, true)
        : each,
    );
  });
  return next;
}
