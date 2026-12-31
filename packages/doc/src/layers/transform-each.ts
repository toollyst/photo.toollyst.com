import {
  type Affine,
  applyAffine,
  clampPlacement,
  flipPlacement,
  multiplyAffine,
  type Placement,
  placementAffine,
  placementFromAffine,
  type Rect,
  rotateAffine,
  type Size,
  scaleAffine,
  seededRandom,
  translateAffine,
} from '@photo/engine';
import type { PhotoDocument } from '../document';
import { chained, type Edit } from '../edit';
import { duplicate } from '../edits';
import { boxMove } from '../mask/linked-mask';
import { BOARD_TOOL } from '../read';
import { placedBox, thingsOf } from './align';
import {
  moveAll,
  placedBounds,
  type ThingsMove,
  transformSteps,
  turnedBounds,
  unionOf,
} from './transform';

/**
 * Illustrator's Transform Each: every item scaled, moved, turned and
 * mirrored about its own reference point, not about the box around them
 * all. Scales are %, moves 0–1 of the frame, turns degrees clockwise;
 * `origin` is the reference point inside each box (0–1, the middle when
 * left out). `random` varies each item's amounts between none and the
 * amount asked, the same for the same `seed`.
 */
export type EachTransform = {
  scaleX?: number;
  scaleY?: number;
  moveX?: number;
  moveY?: number;
  rotate?: number;
  flipX?: boolean;
  flipY?: boolean;
  origin?: readonly [number, number];
  random?: boolean;
  seed?: number;
};

const SQUARE: Size = { width: 1, height: 1 };

/** Whether two boxes are the same but for rounding. */
const same = (a: Placement, b: Placement) =>
  (['x', 'y', 'width', 'height', 'rotation'] as const).every(
    (key) => Math.abs(a[key] - b[key]) < 1e-9,
  ) &&
  !a.flipX === !b.flipX &&
  !a.flipY === !b.flipY;

/** One box transformed about its own reference point, in a frame of `size` pixels. */
export function transformOne(
  box: Placement,
  how: EachTransform,
  share = 1,
  size: Size = SQUARE,
): Placement {
  const { width: W, height: H } = size;
  const sx = 1 + ((how.scaleX ?? 100) / 100 - 1) * share;
  const sy = 1 + ((how.scaleY ?? 100) / 100 - 1) * share;
  const turn = (how.rotate ?? 0) * share;
  const [ox, oy] = how.origin ?? [0.5, 0.5];
  // Scaled along the box's own sides about the reference point (in the
  // box's units), turned about where that point is, then moved: one map.
  const own = placementAffine(box, size);
  const [px, py] = applyAffine(own, ox, oy);
  const scaled = multiplyAffine(
    own,
    multiplyAffine(
      translateAffine(ox, oy),
      multiplyAffine(
        scaleAffine(Math.abs(sx), Math.abs(sy)),
        translateAffine(-ox, -oy),
      ),
    ),
  );
  const map = multiplyAffine(
    translateAffine((how.moveX ?? 0) * share * W, (how.moveY ?? 0) * share * H),
    multiplyAffine(rotateAffine(turn, px, py), scaled),
  );
  let next = placementFromAffine(map, size, box) ?? box;
  // Mirrored across the reference point, moved with the item.
  const ax = (px + (how.moveX ?? 0) * share * W) / W;
  const ay = (py + (how.moveY ?? 0) * share * H) / H;
  if (how.flipX) next = flipPlacement(next, 'horizontal', ax);
  if (how.flipY) next = flipPlacement(next, 'vertical', ay);
  return clampPlacement(next);
}

/** Several boxes transformed as the one thing they are, about a point of the box round what shows of them: their map, in pixels. */
export function transformTogether(
  around: Rect,
  how: EachTransform,
  share: number,
  size: Size,
): Affine {
  const { width: W, height: H } = size;
  const [ox, oy] = how.origin ?? [0.5, 0.5];
  const px = (around.x + around.width * ox) * W;
  const py = (around.y + around.height * oy) * H;
  const grow = (percent = 100, flip?: boolean) =>
    Math.max(Math.abs(1 + (percent / 100 - 1) * share), 1e-3) * (flip ? -1 : 1);
  return multiplyAffine(
    translateAffine(
      px + (how.moveX ?? 0) * share * W,
      py + (how.moveY ?? 0) * share * H,
    ),
    multiplyAffine(
      scaleAffine(how.flipX ? -1 : 1, how.flipY ? -1 : 1),
      multiplyAffine(
        rotateAffine((how.rotate ?? 0) * share, 0, 0),
        multiplyAffine(
          scaleAffine(grow(how.scaleX), grow(how.scaleY)),
          translateAffine(-px, -py),
        ),
      ),
    ),
  );
}

/** Boxes and the points on them taken by a map in pixels of the frame. */
export const movedByMap = (
  map: Affine,
  size: Size,
): Pick<ThingsMove, 'box' | 'point'> => ({
  box: (from) => {
    const to = placementFromAffine(
      multiplyAffine(map, placementAffine(from, size)),
      size,
      from,
    );
    return to ? clampPlacement(to) : from;
  },
  point: (x, y) => {
    const [px, py] = applyAffine(map, x * size.width, y * size.height);
    return [px / size.width, py / size.height];
  },
});

/**
 * Transform Each over the things of `ids` (steps, or layers with all that
 * is on them), as one edit: one that draws in one box along its own sides,
 * a layer of several as one thing. Locked items and text in a fixed spot
 * stay. Null when nothing moves.
 */
export function transformEach(
  photo: PhotoDocument,
  ids: readonly string[],
  how: EachTransform,
  size: Size = SQUARE,
): Edit | null {
  const random = how.random ? seededRandom(how.seed ?? 1) : null;
  const made = moveAll(
    photo,
    thingsOf(photo, ids, { frame: size }).map(({ id, items, box }) => {
      const share = random ? random() : 1;
      if (items.length === 1) {
        const [{ box: from }] = items;
        const to = transformOne(from, how, share, size);
        return {
          ids: [id],
          box: () => to,
          point: boxMove(from, to, size) ?? ((x, y) => [x, y]),
        };
      }
      const map = transformTogether(box, how, share, size);
      return { ids: [id], ...movedByMap(map, size) };
    }),
    size,
  );
  return (
    made && {
      label: 'Transform each',
      steps: made.steps,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/**
 * The last transformation, to do again (Illustrator's Transform Again,
 * ⌘D): Transform Each as it was, or the items moved, scaled and turned
 * together about the box around them (scales as factors). `copy` repeats
 * it on a copy, as a transformation made while copying does.
 */
export type TransformRecipe = (
  | { kind: 'each'; how: EachTransform }
  | {
      kind: 'together';
      by?: readonly [number, number];
      scaleX?: number;
      scaleY?: number;
      rotate?: number;
    }
) & { copy?: boolean };

/** The id that moves an item a duplicate left selected: a layer stands for its own step. */
function copiedId(made: Edit): string | null {
  const { selection } = made;
  if (selection.kind === 'group') return selection.groupId;
  if (selection.kind !== 'step') return null;
  const step = made.steps.find((each) => each.id === selection.stepId);
  return step?.toolId === BOARD_TOOL && step.groupId
    ? step.groupId
    : selection.stepId;
}

/**
 * The last transformation again on `ids`, or on copies of them made first
 * (`recipe.copy`), as one edit. Its result is the ids it moved: the
 * copies when it copied. Null when nothing moves.
 */
export function transformAgain(
  photo: PhotoDocument,
  ids: readonly string[],
  recipe: TransformRecipe,
  size?: Size,
): Edit<string[]> | null {
  const targets: string[] = recipe.copy ? [] : [...ids];
  const copies = recipe.copy
    ? ids.map((id) => (now: PhotoDocument) => {
        const made = duplicate(
          now,
          now.steps.some((step) => step.id === id)
            ? { kind: 'step', stepId: id }
            : { kind: 'group', groupId: id },
        );
        const copy = made && copiedId(made);
        if (copy) targets.push(copy);
        return made;
      })
    : [];
  const edit = chained(photo, [
    ...copies,
    (now) => {
      if (recipe.kind === 'each') {
        return transformEach(now, targets, recipe.how, size);
      }
      const from = placedBounds(now, targets, size);
      if (!from) return null;
      const sx = recipe.scaleX ?? 1;
      const sy = recipe.scaleY ?? 1;
      const [bx, by] = recipe.by ?? [0, 0];
      return transformSteps(now, targets, {
        from,
        to: {
          x: from.x + (from.width * (1 - sx)) / 2 + bx,
          y: from.y + (from.height * (1 - sy)) / 2 + by,
          width: Math.max(from.width * sx, 0.001),
          height: Math.max(from.height * sy, 0.001),
        },
        rotation: recipe.rotate ?? 0,
        size,
      });
    },
  ]);
  return edit ? { ...edit, label: 'Transform again', result: targets } : null;
}

/**
 * The transformation an edit made, to do again: null unless it only moved,
 * scaled, turned or mirrored boxes (the same steps, in the same order).
 * When every box changed the same way about its own middle it is that,
 * each; otherwise the box around them all moved, scaled and turned.
 */
export function transformOf(
  before: Pick<PhotoDocument, 'steps'>,
  after: Pick<PhotoDocument, 'steps'>,
  size: Size = SQUARE,
): TransformRecipe | null {
  if (
    before.steps.length !== after.steps.length ||
    before.steps.some((step, k) => step.id !== after.steps[k].id)
  ) {
    return null;
  }
  const pairs: [Placement, Placement][] = [];
  for (const [k, step] of after.steps.entries()) {
    const old = before.steps[k];
    if (old === step || JSON.stringify(old) === JSON.stringify(step)) continue;
    const from = placedBox(old)?.box;
    const to = placedBox(step)?.box;
    if (!from || !to) return null;
    pairs.push([from, to]);
  }
  if (!pairs.length) return null;
  const [[from, to]] = pairs;
  const how: EachTransform = {
    scaleX: (to.width / from.width) * 100,
    scaleY: (to.height / from.height) * 100,
    moveX: to.x + to.width / 2 - (from.x + from.width / 2),
    moveY: to.y + to.height / 2 - (from.y + from.height / 2),
    rotate: to.rotation - from.rotation,
    ...(!to.flipX !== !from.flipX ? { flipX: true } : {}),
    ...(!to.flipY !== !from.flipY ? { flipY: true } : {}),
  };
  if (how.flipX || how.flipY) how.rotate = 0;
  if (pairs.every(([a, b]) => same(transformOne(a, how, 1, size), b))) {
    return { kind: 'each', how };
  }
  const was = unionOf(pairs.map(([a]) => turnedBounds(a, size)));
  const now = unionOf(pairs.map(([, b]) => turnedBounds(b, size)));
  if (!was || !now) return null;
  // A turn changes the box around them; it was not scaled.
  const turned = Math.abs(to.rotation - from.rotation) > 1e-9;
  return {
    kind: 'together',
    by: [
      now.x + now.width / 2 - (was.x + was.width / 2),
      now.y + now.height / 2 - (was.y + was.height / 2),
    ],
    scaleX: turned ? 1 : now.width / was.width,
    scaleY: turned ? 1 : now.height / was.height,
    rotate: to.rotation - from.rotation,
  };
}
