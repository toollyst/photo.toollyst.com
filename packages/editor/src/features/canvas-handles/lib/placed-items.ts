import {
  fitAspect,
  getLayerSpec,
  materialize,
  type Placement,
  type Rect,
  type Size,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { isStepOn, type Photo } from '../../../entities/photo';

import { stepHandles } from './step-handles';

/** An overlay drawn in a frame, where it shows, to pick it on the canvas. */
export type PlacedItem = {
  stepId: string;
  name: string;
  /** The box as drawn, in 0–1 units of the frame. */
  placement: Placement;
};

/** The box an overlay's handles draw: its stored one, in the shape of what it holds. */
export function drawnPlacement(
  step: Photo['steps'][number],
  image: Size,
  pictureAspect: (photoId: string) => number,
): Placement | null {
  const handles = stepHandles(step, false, image);
  if (handles?.type !== 'transform') return null;
  const stored = handles.value as Placement;
  const aspect = handles.shapeOf
    ? pictureAspect(handles.shapeOf)
    : handles.measured;
  return aspect > 0
    ? { ...fitAspect(stored, aspect, image), rotation: stored.rotation }
    : stored;
}

/** Whether a step changes the frame (crop, resize), so boxes before it move. */
function reframes(step: Photo['steps'][number]) {
  const tool = getTool(step.toolId);
  return (
    !tool ||
    materialize(tool, step).some(
      (layer) => getLayerSpec(layer.kind)?.role === 'geometry',
    )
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
  const items: PlacedItem[] = [];
  for (let i = Math.min(last, photo.steps.length - 1); i >= 0; i--) {
    const step = photo.steps[i];
    if (!isStepOn(photo, step)) continue;
    const tool = getTool(step.toolId);
    if (!tool) continue;
    if (reframes(step)) break;
    const placement = drawnPlacement(step, image, pictureAspect);
    if (placement) items.push({ stepId: step.id, name: tool.name, placement });
  }
  return items;
}

/** Whether a point, in 0–1 units of the image, falls in a turned box. */
export function hits(placement: Placement, point: Size, image: Size) {
  const w = placement.width * image.width;
  const h = placement.height * image.height;
  const cx = placement.x * image.width + w / 2;
  const cy = placement.y * image.height + h / 2;
  const angle = (-placement.rotation * Math.PI) / 180;
  const dx = point.width * image.width - cx;
  const dy = point.height * image.height - cy;
  const x = dx * Math.cos(angle) - dy * Math.sin(angle);
  const y = dx * Math.sin(angle) + dy * Math.cos(angle);
  return Math.abs(x) <= w / 2 && Math.abs(y) <= h / 2;
}

/** The upright bounds of a turned box, in 0–1 units, e.g. to mark on rulers. */
export function boundsOf(placement: Placement, image: Size): Rect {
  const w = placement.width * image.width;
  const h = placement.height * image.height;
  const cx = placement.x * image.width + w / 2;
  const cy = placement.y * image.height + h / 2;
  const angle = (placement.rotation * Math.PI) / 180;
  const halfW =
    (Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h) / 2;
  const halfH =
    (Math.abs(Math.sin(angle)) * w + Math.abs(Math.cos(angle)) * h) / 2;
  return {
    x: (cx - halfW) / image.width,
    y: (cy - halfH) / image.height,
    width: (halfW * 2) / image.width,
    height: (halfH * 2) / image.height,
  };
}
