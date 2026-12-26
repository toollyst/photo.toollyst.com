import type { Placement, Size } from '@photo/engine';

import { placedBox } from './align';
import type { PhotoDocument, Step } from './document';
import { boxMove, withMovedMasks } from './linked-mask';
import { BOARD_TOOL, groupSteps, inGroup, onlyThingOn } from './read';

/*
 * A thing with corrections on its own layer is moved, sized and turned as
 * the one thing it is: what corrects a part of it stays on that part, so its
 * mask goes along, all of it, what was found in it too.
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

/** `steps`, the photo's own after boxes among them moved, with what corrects a moved thing moved the same. */
export function followed(
  photo: PhotoDocument,
  steps: Step[],
  size?: Size,
): Step[] {
  let next = steps;
  steps.forEach((step, index) => {
    const was = photo.steps[index];
    const { groupId } = step;
    if (step === was || was?.id !== step.id || !groupId) return;
    if (onlyThingOn(photo, groupId)?.id !== step.id) return;
    if (groupSteps(photo, groupId).length < 3) return;
    const [from, to] = [placedBox(was)?.box, placedBox(step)?.box];
    const map = from && to && !isSame(from, to) && boxMove(from, to, size);
    if (!map) return;
    next = next.map((each) =>
      each.id !== step.id &&
      inGroup(photo, each, groupId) &&
      followsThing(photo, each)
        ? withMovedMasks(each, map, size, undefined, true)
        : each,
    );
  });
  return next;
}
