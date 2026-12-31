import {
  type Affine,
  applyAffine,
  clampPlacement,
  invertAffine,
  multiplyAffine,
  type Placement,
  placementAffine,
  placementBounds,
  placementFromAffine,
  type Rect,
  rotateAffine,
  type Size,
  scaleAffine,
  translateAffine,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { followed, followsThing } from '../followed';
import { placeBox, withMovedMasks } from '../mask/linked-mask';
import { stepLayers } from '../step-layers';
import { layerOf, placedOf, reachOf } from './align';
import { isHeld } from './locks';
import { tiedWith } from './ties';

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
 * of what it draws, slanted or bent too (`placementBounds`).
 */
export const turnedBounds = (box: Placement, size: Size = SQUARE): Rect =>
  placementBounds(box, size);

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

/**
 * The group's map in pixels of the frame: `from` onto `to`, then turned
 * `rotation` degrees about the middle of `to`.
 */
export function groupAffine(how: GroupTransform): Affine {
  const { from, to, rotation = 0, size = SQUARE } = how;
  const { width: W, height: H } = size;
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  const scaled = multiplyAffine(
    translateAffine(to.x * W, to.y * H),
    multiplyAffine(
      scaleAffine(sx, sy),
      translateAffine(-from.x * W, -from.y * H),
    ),
  );
  if (!rotation) return scaled;
  return multiplyAffine(
    rotateAffine(
      rotation,
      (to.x + to.width / 2) * W,
      (to.y + to.height / 2) * H,
    ),
    scaled,
  );
}

/**
 * Where one box goes when its group goes from `from` to `to` and turns:
 * the box's map after the group's, read back as a box. A turned box
 * scaled more one way than the other slants, as Illustrator's does; its
 * mirror, perspective and warp go with it.
 */
export function transformBox(box: Placement, how: GroupTransform): Placement {
  const size = how.size ?? SQUARE;
  const moved = placementFromAffine(
    multiplyAffine(groupAffine(how), placementAffine(box, size)),
    size,
    box,
  );
  return moved ? clampPlacement(moved) : box;
}

/**
 * Where a point of the picture (0–1) goes when a group goes from `from` to
 * `to` and turns: what is on a layer moved whole, its masks with it.
 */
export function groupMove(
  how: GroupTransform,
): (x: number, y: number) => [number, number] {
  const { width: W, height: H } = how.size ?? SQUARE;
  const map = groupAffine(how);
  return (px, py) => {
    const [x, y] = applyAffine(map, px * W, py * H);
    return [x / W, y / H];
  };
}

const near = (a: Placement, b: Placement) =>
  Math.abs(a.x - b.x) < 1e-9 &&
  Math.abs(a.y - b.y) < 1e-9 &&
  Math.abs(a.width - b.width) < 1e-9 &&
  Math.abs(a.height - b.height) < 1e-9 &&
  Math.abs(a.rotation - b.rotation) < 1e-9;

/**
 * Things that go together one way: `box` says where each box of theirs
 * goes, `point` where a point of the picture on them does (0–1).
 */
export type ThingsMove = {
  ids: readonly string[];
  box: (box: Placement) => Placement;
  point: (x: number, y: number) => [number, number];
};

const round12 = (n: number) => Math.round(n * 1e12) / 1e12;

/** Moved by a share of the picture across and down. */
export const movedBy = (
  dx: number,
  dy: number,
): Pick<ThingsMove, 'box' | 'point'> => ({
  // Floats' noise off, so edges lined up are one number.
  box: (box) =>
    clampPlacement({ ...box, x: round12(box.x + dx), y: round12(box.y + dy) }),
  point: (x, y) => [x + dx, y + dy],
});

/**
 * The steps once every one of `moves` has gone its way, at once: each box,
 * the masks over the whole picture that go with it, and with a whole layer
 * its own mask and its adjustments'. `boxed` are those with a box. Null
 * when nothing moves.
 */
export function moveAll(
  photo: PhotoDocument,
  moves: readonly ThingsMove[],
  size?: Size,
): { steps: Step[]; boxed: string[] } | null {
  const by = new Map(
    moves.flatMap((move) =>
      move.ids.map((id) => [layerOf(photo, id), move] as const),
    ),
  );
  // What is linked to a thing goes as it does, unless it goes its own way.
  const linked = tiedWith(photo, [...by.keys()]);
  if (linked.length) {
    for (const [id, move] of [...by]) {
      for (const other of tiedWith(photo, [id])) {
        if (linked.includes(other) && !by.has(other)) by.set(other, move);
      }
    }
  }
  const reach = reachOf(photo, [...by.keys()]);
  const boxed: string[] = [];
  let moved = false;
  const steps = photo.steps.map((step) => {
    const at = reach.get(step.id);
    const move = at && by.get(at.of);
    if (!at || !move) return step;
    if (at.placed) {
      const { path, box } = at.placed;
      boxed.push(step.id);
      const next = move.box(box);
      if (near(next, box)) return step;
      moved = true;
      return placeBox(step, path, box, next, size);
    }
    // On a layer moved whole, without a box of its own: the layer's own
    // step, an adjustment on it; one that corrects a single thing goes
    // with that.
    return photo.groups[at.of] && !followsThing(photo, step)
      ? withMovedMasks(step, move.point, size)
      : step;
  });
  return moved ? { steps: followed(photo, steps, size), boxed } : null;
}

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
  const { from, to, rotation = 0, size } = how;
  const made = moveAll(
    photo,
    [{ ids, box: (box) => transformBox(box, how), point: groupMove(how) }],
    size,
  );
  if (!made) return null;
  const scaled =
    Math.abs(to.width - from.width) > 1e-9 ||
    Math.abs(to.height - from.height) > 1e-9;
  return {
    label: rotation ? 'Rotate items' : scaled ? 'Scale items' : 'Move items',
    steps: made.steps,
    selection: photo.selection,
    key: `transform:${made.boxed.join(',')}`,
    live: true,
    result: undefined,
  };
}

/**
 * An edit that moved one box, scaled, turned or slanted it, with the layers
 * linked to it gone the same way: what a hand does to one of them, by its
 * handles or its numbers, all of them do. As it is when it did anything
 * else too, or nothing is linked to that.
 */
export function withLinked<Result>(
  photo: PhotoDocument,
  edit: Edit<Result> | null,
  size: Size = SQUARE,
): Edit<Result> | null {
  if (!edit || edit.steps.length !== photo.steps.length) return edit;
  let at = -1;
  for (const [i, step] of edit.steps.entries()) {
    if (step === photo.steps[i]) continue;
    if (at >= 0 || step.id !== photo.steps[i].id) return edit;
    at = i;
  }
  if (at < 0) return edit;
  const [was, now] = [photo.steps[at], edit.steps[at]];
  const ids = tiedWith(photo, [was.id]);
  if (!ids.length || isHeld(photo, was, 'place')) return edit;
  const boxOf = (step: Step) =>
    stepLayers(step)?.[0]?.props.placement as Placement | undefined;
  const [from, to] = [boxOf(was), boxOf(now)];
  if (!from || !to || near(from, to)) return edit;
  const back = invertAffine(placementAffine(from, size));
  if (!back) return edit;
  const map = multiplyAffine(placementAffine(to, size), back);
  const { width: W, height: H } = size;
  const made = moveAll(
    { ...photo, steps: edit.steps },
    [
      {
        ids,
        box: (box) => {
          const moved = placementFromAffine(
            multiplyAffine(map, placementAffine(box, size)),
            size,
            box,
          );
          return moved ? clampPlacement(moved) : box;
        },
        point: (x, y) => {
          const [px, py] = applyAffine(map, x * W, y * H);
          return [px / W, py / H];
        },
      },
    ],
    size,
  );
  if (!made) return edit;
  // That one is where it was put, whatever it is linked to.
  return {
    ...edit,
    steps: made.steps.map((step, i) => (i === at ? now : step)),
  };
}
