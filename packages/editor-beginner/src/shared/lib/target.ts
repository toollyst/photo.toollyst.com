import { BOARD_TOOL, type PhotoDocument, type Step } from '@photo/doc';
/**
 * What is selected, as people see it: a step (a text, a shape, an effect…),
 * `null` for the photo itself, `undefined` for nothing. A layer with one
 * thing on it is that thing.
 */
export function selectedThing(photo: PhotoDocument): Step | null | undefined {
  const { selection } = photo;
  if (selection.kind === 'source') return null;
  if (selection.kind === 'output') return undefined;
  if (selection.kind === 'group') {
    const group = photo.groups[selection.groupId];
    if (!group?.board) return undefined;
    return single(photo, group.id) ?? boardStep(photo, group.id);
  }
  const step = photo.steps.find((each) => each.id === selection.stepId);
  if (!step) return undefined;
  if (step.toolId === BOARD_TOOL && step.groupId) {
    return single(photo, step.groupId) ?? step;
  }
  return step;
}

/** The only thing on a layer, if it holds just one (and no layer in it). */
function single(photo: PhotoDocument, groupId: string): Step | undefined {
  const on = photo.steps.filter(
    (step) => step.groupId === groupId && step.toolId !== BOARD_TOOL,
  );
  const holdsLayers = Object.values(photo.groups).some(
    (group) => group.parent === groupId,
  );
  return on.length === 1 && !holdsLayers ? on[0] : undefined;
}

const boardStep = (photo: PhotoDocument, groupId: string) =>
  photo.steps.find(
    (step) => step.groupId === groupId && step.toolId === BOARD_TOOL,
  );
