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
import {
  BOARD_TOOL,
  isStepLocked,
  isStepOn,
  type Photo,
  stepHandles,
} from '../../../entities/photo';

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
  /** Neither it nor what it is on may be moved. */
  locked?: true;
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

/** Whether a step changes the frame (crop, resize), so boxes before it move: asked of each once. */
const framing = new WeakMap<Photo['steps'][number], boolean>();
function reframes(step: Photo['steps'][number]): boolean {
  let known = framing.get(step);
  if (known === undefined) {
    const layers = stepLayers(step);
    known =
      !layers ||
      layers.some((layer) => getLayerSpec(layer.kind)?.role === 'geometry');
    framing.set(step, known);
  }
  return known;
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
    if (reframes(step) && isStepOn(photo, step)) break;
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
  const items: PlacedItem[] = [];
  const listed = listOf(photo, last, image, pictureAspect);
  for (let i = listed.items.length - 1; i >= 0; i--) {
    const item = listed.items[i];
    if (item) items.push(item);
  }
  return items;
}

/** What `placedItems` found, by the steps' places, and what it was asked. */
type Listed = {
  steps: Photo['steps'];
  last: number;
  image: Size;
  /** Null: one without a box, or not on; none for those under what changes the frame. */
  items: readonly (PlacedItem | null | undefined)[];
  /** It holds for these steps alone: a box is in the shape of another photo's picture. */
  once: boolean;
};
/** The last list for the groups of a document: a drag leaves them as they are. */
const lists = new WeakMap<Photo['groups'], Listed>();

function itemOf(
  photo: Photo,
  step: Photo['steps'][number],
  image: Size,
  pictureAspect: (photoId: string) => number,
): PlacedItem | null {
  if (!isStepOn(photo, step)) return null;
  const tool = getTool(step.toolId);
  const placement = tool && drawnPlacement(step, image, pictureAspect);
  if (!placement) return null;
  const item: PlacedItem = { stepId: step.id, name: tool.name, placement };
  if (showsThrough(photo, step)) {
    item.placement = shownPlacement(photo, step, placement, image);
    item.through = true;
  }
  if (isStepLocked(photo, step)) item.locked = true;
  return item;
}

function listOf(
  photo: Photo,
  last: number,
  image: Size,
  pictureAspect: (photoId: string) => number,
): Listed {
  const { steps, groups } = photo;
  let once = false;
  const aspect = (id: string) => {
    once = true;
    return pictureAspect(id);
  };
  const before = lists.get(groups);
  const known =
    before &&
    !before.once &&
    before.last === last &&
    before.image.width === image.width &&
    before.image.height === image.height &&
    before.steps.length === steps.length
      ? before
      : null;
  const changed = known
    ? steps.flatMap((step, i) => (step === known.steps[i] ? [] : [i]))
    : [];
  // A layer moved, of thousands: the others are where they were. One that
  // moves what is on it, or the frame, says something of the rest.
  const alone = changed.every(
    (i) =>
      ![steps[i], known?.steps[i]].some(
        (step) => step && (step.toolId === BOARD_TOOL || reframes(step)),
      ),
  );
  if (known && alone && !changed.length) return known;
  // Each asks which layers it is on, thousands of them of the same photo.
  keepIndex(photo);
  let items: (PlacedItem | null | undefined)[];
  if (known && alone) {
    items = [...known.items];
    for (const i of changed) {
      // Not one under what changes the frame: nothing there is listed.
      if (items[i] !== undefined) {
        items[i] = itemOf(photo, steps[i], image, aspect);
      }
    }
  } else {
    items = [];
    const end = Math.min(last, steps.length - 1);
    for (let i = end; i >= 0; i--) {
      const step = steps[i];
      if (reframes(step) && getTool(step.toolId) && isStepOn(photo, step)) {
        break;
      }
      items[i] = itemOf(photo, step, image, aspect);
    }
  }
  const listed = { steps, last, image, items, once };
  lists.set(groups, listed);
  return listed;
}
/** Whether a point, in 0–1 units of the image, falls on what a box draws. */
export const hits = (placement: Placement, point: Size, image: Size) =>
  placementHits(placement, { x: point.width, y: point.height }, image);

/** The upright bounds of what a box draws, in 0–1 units, e.g. to mark on rulers. */
export const boundsOf = (placement: Placement, image: Size): Rect =>
  placementBounds(placement, image);
