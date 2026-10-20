import {
  clampPlacement,
  isDistorted,
  type Placement,
  placementBounds,
  type Rect,
  type Size,
} from '@photo/engine';
import { placedOf } from './align';
import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { placeBox, withMovedMasks } from './linked-mask';
import { inGroup, isStepLocked } from './read';

/**
 * Several boxes moved, scaled or turned as one, as a selection's bounding
 * box does in Illustrator: everything in `from` lands where it sits in `to`,
 * then turns `rotation` degrees (clockwise) about the middle of `to`. Rects
 * are in 0–1 units of the frame; `size` is the frame in pixels, so turning
 * keeps shapes true on a frame that is not square.
 */
export type GroupTransform = {
  from: Rect;
  to: Rect;
  rotation?: number;
  size?: Size;
};

const SQUARE: Size = { width: 1, height: 1 };

/**
 * The upright bounds of a turned box, in 0–1 units of a frame of `size`:
 * of what it draws, when it is also slanted or bent.
 */
export function turnedBounds(box: Placement, size: Size = SQUARE): Rect {
  if (box.skewX || box.skewY || isDistorted(box)) {
    return placementBounds(box, size);
  }
  const w = box.width * size.width;
  const h = box.height * size.height;
  const angle = (box.rotation * Math.PI) / 180;
  const halfW =
    (Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h) / 2;
  const halfH =
    (Math.abs(Math.sin(angle)) * w + Math.abs(Math.cos(angle)) * h) / 2;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return {
    x: cx - halfW / size.width,
    y: cy - halfH / size.height,
    width: (halfW * 2) / size.width,
    height: (halfH * 2) / size.height,
  };
}

/** The box around several rects; null for none. */
export function unionOf(rects: readonly Rect[]): Rect | null {
  if (!rects.length) return null;
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * The box around the boxes of `ids` (steps, or groups naming the steps on
 * them) that move, as `transformSteps` takes them. Null when none has a box.
 */
export function placedBounds(
  photo: PhotoDocument,
  ids: readonly string[],
  size?: Size,
): Rect | null {
  return unionOf(
    placedOf(photo, ids).map(({ box }) => turnedBounds(box, size)),
  );
}

/** Where one box goes when its group goes from `from` to `to` and turns. */
export function transformBox(box: Placement, how: GroupTransform): Placement {
  const { from, to, rotation = 0, size = SQUARE } = how;
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  const cx = to.x + (box.x + box.width / 2 - from.x) * sx;
  const cy = to.y + (box.y + box.height / 2 - from.y) * sy;
  // A turned box scaled more one way than the other: each side grows by
  // how much the scale stretches its own direction.
  const angle = (box.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const width = box.width * Math.hypot(sx * cos, sy * sin);
  const height = box.height * Math.hypot(sx * sin, sy * cos);
  let x = cx;
  let y = cy;
  if (rotation) {
    // About the middle of `to`, in pixels, so the turn is a true turn.
    const turn = (rotation * Math.PI) / 180;
    const mx = to.x + to.width / 2;
    const my = to.y + to.height / 2;
    const dx = (cx - mx) * size.width;
    const dy = (cy - my) * size.height;
    x = mx + (dx * Math.cos(turn) - dy * Math.sin(turn)) / size.width;
    y = my + (dx * Math.sin(turn) + dy * Math.cos(turn)) / size.height;
  }
  // Mirror, slant, corners and warp go with the box.
  return clampPlacement({
    ...box,
    x: x - width / 2,
    y: y - height / 2,
    width,
    height,
    rotation: box.rotation + rotation,
  });
}

/**
 * Where a point of the picture (0–1) goes when a group goes from `from` to
 * `to` and turns: what is on a layer moved whole, its masks with it.
 */
export function groupMove(
  how: GroupTransform,
): (x: number, y: number) => [number, number] {
  const { from, to, rotation = 0, size = SQUARE } = how;
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  const turn = (rotation * Math.PI) / 180;
  const mx = to.x + to.width / 2;
  const my = to.y + to.height / 2;
  return (px, py) => {
    const x = to.x + (px - from.x) * sx;
    const y = to.y + (py - from.y) * sy;
    if (!rotation) return [x, y];
    const dx = (x - mx) * size.width;
    const dy = (y - my) * size.height;
    return [
      mx + (dx * Math.cos(turn) - dy * Math.sin(turn)) / size.width,
      my + (dx * Math.sin(turn) + dy * Math.cos(turn)) / size.height,
    ];
  };
}

const near = (a: Placement, b: Placement) =>
  Math.abs(a.x - b.x) < 1e-9 &&
  Math.abs(a.y - b.y) < 1e-9 &&
  Math.abs(a.width - b.width) < 1e-9 &&
  Math.abs(a.height - b.height) < 1e-9 &&
  Math.abs(a.rotation - b.rotation) < 1e-9;

/**
 * Moves, scales and turns the boxes of `ids` (steps, or groups standing for
 * the steps on them) together, as one edit: dragging several picked items,
 * or a whole layer, on the canvas. Masks over the whole picture go with
 * what they mask: each box's own, and a whole layer's (its own and its
 * adjustments') with the layer. Text in a fixed spot has no box and stays.
 * Null when nothing moves.
 */
export function transformSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  how: GroupTransform,
): Edit | null {
  const items = placedOf(photo, ids);
  const moved = new Map<
    string,
    [path: string, from: Placement, to: Placement]
  >();
  for (const { step, path, box } of items) {
    const next = transformBox(box, how);
    if (!near(next, box)) moved.set(step.id, [path, box, next]);
  }
  if (!moved.size) return null;
  const { from, to, rotation = 0, size } = how;
  const placed = new Set(items.map(({ step }) => step.id));
  const groups = ids.filter((id) => photo.groups[id]);
  const whole = groupMove(how);
  const scaled =
    Math.abs(to.width - from.width) > 1e-9 ||
    Math.abs(to.height - from.height) > 1e-9;
  return {
    label: rotation ? 'Rotate items' : scaled ? 'Scale items' : 'Move items',
    steps: photo.steps.map((step) => {
      const change = moved.get(step.id);
      if (change) return placeBox(step, ...change, size);
      // On a layer moved whole, without a box of its own: the layer's own
      // step, an adjustment on it.
      const carried =
        !placed.has(step.id) &&
        groups.some((id) => inGroup(photo, step, id)) &&
        !isStepLocked(photo, step);
      return carried ? withMovedMasks(step, whole, size) : step;
    }),
    selection: photo.selection,
    key: `transform:${items.map(({ step }) => step.id).join(',')}`,
    live: true,
    result: undefined,
  };
}
