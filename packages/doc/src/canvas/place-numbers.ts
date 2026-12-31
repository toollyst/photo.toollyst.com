import { placementBounds, type Size } from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { type AlignOptions, thingsOf } from '../layers/align';
import {
  moveAll,
  movedBy,
  type ThingsMove,
  unionOf,
} from '../layers/transform';
import {
  movedByMap,
  transformOne,
  transformTogether,
} from '../layers/transform-each';
import { boxMove } from '../mask/linked-mask';
import { drawnPlacement } from './layout';

/*
 * Where things are and how big, in numbers of the picture's pixels, read
 * and typed (Photoshop's options bar, Illustrator's Transform panel). The
 * place is of what shows, as lining up goes by it: 0 is flush with the
 * picture's edge, turned or not. One thing's sides are its own, so a turned
 * one typed wider doesn't slant; several, or a layer of several, are the
 * upright box round them.
 */

/** The point the numbers are of and changes are made about: 0–1 across and down the box. */
export type PlacePoint = readonly [number, number];

export type PlaceNumbers = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees clockwise; of several, how far to turn them from here: 0. */
  rotation: number;
};

type PlaceOptions = Required<Pick<AlignOptions, 'frame'>> &
  Pick<AlignOptions, 'pictureAspect'> & { point?: PlacePoint };

const MIDDLE: PlacePoint = [0.5, 0.5];

/** What the numbers are of: the things, the box round what shows, and the one box when there is only one. */
function placedAs(
  photo: PhotoDocument,
  ids: readonly string[],
  { frame, pictureAspect }: PlaceOptions,
) {
  const things = thingsOf(photo, ids, { frame, pictureAspect });
  const box = unionOf(things.map((thing) => thing.box));
  if (!box) return null;
  const items = things.flatMap((thing) => thing.items);
  const only = items.length === 1 ? items[0] : undefined;
  return {
    things,
    box,
    only: only && {
      box: only.box,
      drawn: drawnPlacement(only.step, only.box, frame, pictureAspect),
    },
  };
}

/** The numbers of `ids` (steps, or layers); null when none of them has a box that moves. */
export function placeNumbers(
  photo: PhotoDocument,
  ids: readonly string[],
  options: PlaceOptions,
): PlaceNumbers | null {
  const placed = placedAs(photo, ids, options);
  if (!placed) return null;
  const { box, only } = placed;
  const { width: W, height: H }: Size = options.frame;
  const [px, py] = options.point ?? MIDDLE;
  return {
    x: (box.x + box.width * px) * W,
    y: (box.y + box.height * py) * H,
    width: (only?.drawn ?? box).width * W,
    height: (only?.drawn ?? box).height * H,
    rotation: only?.box.rotation ?? 0,
  };
}

/**
 * The numbers typed, the others staying: sized and turned about the point
 * they are of. `keep` sizes the other side along. One undo, typed again
 * over; null when nothing changes.
 */
export function setPlaceNumbers(
  photo: PhotoDocument,
  ids: readonly string[],
  to: Partial<PlaceNumbers>,
  { keep = false, ...options }: PlaceOptions & { keep?: boolean },
): Edit | null {
  const now = placeNumbers(photo, ids, options);
  const placed = placedAs(photo, ids, options);
  if (!now || !placed) return null;
  const { frame } = options;
  const point = options.point ?? MIDDLE;
  const grow = (side: 'width' | 'height') =>
    to[side] === undefined || !now[side]
      ? 1
      : Math.max(to[side], 1) / now[side];
  const [across, down] = [grow('width'), grow('height')];
  const both = keep ? (to.width !== undefined ? across : down) : null;
  const how = {
    scaleX: (both ?? across) * 100,
    scaleY: (both ?? down) * 100,
    rotate: to.rotation === undefined ? 0 : to.rotation - now.rotation,
    origin: point,
  };
  const { things, box, only } = placed;
  const moves = things.map(({ id }) => id);
  let move: Pick<ThingsMove, 'box' | 'point'>;
  if (only) {
    const sized = transformOne(only.box, how, 1, frame);
    // Its place is of what shows, which sizing and turning changed.
    const shown = placementBounds(
      transformOne(only.drawn, how, 1, frame),
      frame,
    );
    const by = movedBy(
      to.x === undefined
        ? 0
        : to.x / frame.width - shown.x - shown.width * point[0],
      to.y === undefined
        ? 0
        : to.y / frame.height - shown.y - shown.height * point[1],
    );
    const next = by.box(sized);
    move = {
      box: () => next,
      point: boxMove(only.box, next, frame) ?? ((x, y) => [x, y]),
    };
  } else {
    move = movedByMap(
      transformTogether(
        box,
        {
          ...how,
          moveX: to.x === undefined ? 0 : (to.x - now.x) / frame.width,
          moveY: to.y === undefined ? 0 : (to.y - now.y) / frame.height,
        },
        1,
        frame,
      ),
      frame,
    );
  }
  const made = moveAll(photo, [{ ids: moves, ...move }], frame);
  return (
    made && {
      label:
        to.rotation !== undefined
          ? 'Rotate items'
          : to.width !== undefined || to.height !== undefined
            ? 'Scale items'
            : 'Move items',
      steps: made.steps,
      selection: photo.selection,
      key: `place:${Object.keys(to).join('+')}:${made.boxed.join(',')}`,
      result: undefined,
    }
  );
}
