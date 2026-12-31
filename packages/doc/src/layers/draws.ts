import { layerIs, layerKindOf } from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import { BOARD_TOOL, groupSteps } from '../read';
import { drawsOnTop } from '../retouch/bake';
import { isThingStep } from './thing-step';

/*
 * What a layer draws: a thing of its own (text, a picture, a fill), a layer
 * with things on it, or nothing but a change of what is under it.
 */

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Whether a step, or something on the layer whose own step it is, is one that `takes` says. */
function has(photo: Layers, step: Step, takes: (each: Step) => boolean) {
  if (step.toolId !== BOARD_TOOL) return takes(step);
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  return (
    !!group?.board &&
    !group.adjusts &&
    groupSteps(photo, group.id).some(
      (each) => each.toolId !== BOARD_TOOL && takes(each),
    )
  );
}

/**
 * Whether a layer draws something of its own for its mask to look at: a
 * thing (text, an image …), or a layer with things on it.
 */
export const drawsOwn = (photo: Layers, step: Step): boolean =>
  has(photo, step, drawsOnTop);

/**
 * Whether a layer is a thing laid on the photo (a gradient too), or a layer
 * with such things on it: a retouching layer draws, but what it draws is
 * the photo's.
 */
export const isThing = (photo: Layers, step: Step): boolean =>
  has(photo, step, isThingStep);

/** Whether a layer is a picture (a photo placed, pixels), or a layer with one on it. */
export const isPicture = (photo: Layers, step: Step): boolean =>
  has(photo, step, (each) =>
    layerIs(layerKindOf(each.toolId) ?? '', 'picture'),
  );

/** Whether a patch lifts what is there, to move or copy it. */
export const isLift = (step: Step): boolean =>
  step.toolId === 'layer:patch' &&
  (step.values.mode === 'move' || step.values.mode === 'extend');

/**
 * Whether the color an edge loses (`maskDecontaminate`) is of use on a
 * layer's mask: where it cuts out a thing the layer draws, or the photo
 * itself (a cutout), or what is lifted off it (moved, copied). On an
 * adjustment, whose picture is the photo to its last corner, the thing's
 * color would be drawn along the edge outside it.
 */
export const takesFringe = (photo: Layers, step: Step): boolean =>
  isThing(photo, step) || layerKindOf(step.toolId) === 'cutout' || isLift(step);
