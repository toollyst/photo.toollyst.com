import {
  drawnPlacement as drawnBox,
  keepIndex,
  shownPlacement,
  showsThrough,
  stepLayers,
} from '@photo/doc';
import {
  getLayerSpec,
  layerKindOf,
  type Placement,
  placementBounds,
  placementHits,
  type Rect,
  type Size,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { isStepOn, type Photo, stepHandles } from '../../../entities/photo';

/** An overlay drawn in a frame, where it shows, to pick it on the canvas. */
export type PlacedItem = {
  stepId: string;
  name: string;
  /** The box as drawn, in 0–1 units of the frame: where it shows. */
  placement: Placement;
  /**
   * It is on a layer that moves what is on it (a smart object), so its box
   * is where that shows it: picked there, moved only in its settings.
   */
  through?: true;
};

/** The boxes of steps drawn as they are stored, by the step: one that nothing else makes another of. */
const stored = new WeakMap<Photo['steps'][number], Placement>();

/** The box an overlay's handles draw: its stored one, in the shape of what it holds. */
export function drawnPlacement(
  step: Photo['steps'][number],
  image: Size,
  pictureAspect: (photoId: string) => number,
): Placement | null {
  const known = stored.get(step);
  if (known) return known;
  const own = getLayerSpec(layerKindOf(step.toolId) ?? '')?.handles;
  const placed = drawnIn(step, image, pictureAspect);
  // Not one in a fixed spot, nor in the shape of its letters or picture.
  if (
    placed &&
    own?.type === 'transform' &&
    !own.anchor &&
    !own.aspect &&
    !own.shapeOf
  ) {
    stored.set(step, placed);
  }
  return placed;
}

function drawnIn(
  step: Photo['steps'][number],
  image: Size,
  pictureAspect: (photoId: string) => number,
): Placement | null {
  const handles = stepHandles(step, false, image);
  if (handles?.type !== 'transform') return null;
  return drawnBox(step, handles.value as Placement, image, pictureAspect);
}

/** Whether a step changes the frame (crop, resize), so boxes before it move. */
function reframes(step: Photo['steps'][number]) {
  const layers = stepLayers(step);
  return (
    !layers ||
    layers.some((layer) => getLayerSpec(layer.kind)?.role === 'geometry')
  );
}

/**
 * The last step whose result still lines up with step `index`'s frame: every
 * later step up to the first one that reframes the photo. A layer added by
 * hand is edited over this, so the layers above it stay in view.
 */
export function lastInFrame(photo: Photo, index: number) {
  let last = index;
  for (let i = index + 1; i < photo.steps.length; i++) {
    const step = photo.steps[i];
    if (isStepOn(photo, step) && reframes(step)) break;
    last = i;
  }
  return last;
}

/**
 * The overlays with a box (text, images, shapes) that show in the frame after
 * step `last`, topmost first. A step that changes the frame (crop, resize)
 * ends the list: boxes before it no longer line up with what is shown.
 */
export function placedItems(
  photo: Photo,
  last: number,
  image: Size,
  pictureAspect: (photoId: string) => number,
): PlacedItem[] {
  // Each asks which layers it is on, thousands of them of the same photo.
  keepIndex(photo);
  const items: PlacedItem[] = [];
  for (let i = Math.min(last, photo.steps.length - 1); i >= 0; i--) {
    const step = photo.steps[i];
    if (!isStepOn(photo, step)) continue;
    const tool = getTool(step.toolId);
    if (!tool) continue;
    if (reframes(step)) break;
    const placement = drawnPlacement(step, image, pictureAspect);
    if (!placement) continue;
    items.push(
      showsThrough(photo, step)
        ? {
            stepId: step.id,
            name: tool.name,
            placement: shownPlacement(photo, step, placement, image),
            through: true,
          }
        : { stepId: step.id, name: tool.name, placement },
    );
  }
  return items;
}

/** Whether a point, in 0–1 units of the image, falls on what a box draws. */
export const hits = (placement: Placement, point: Size, image: Size) =>
  placementHits(placement, { x: point.width, y: point.height }, image);

/** The upright bounds of what a box draws, in 0–1 units, e.g. to mark on rulers. */
export const boundsOf = (placement: Placement, image: Size): Rect =>
  placementBounds(placement, image);
