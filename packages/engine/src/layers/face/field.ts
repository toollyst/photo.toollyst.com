import { finish, type Steps } from '../../selection/edging/plane';
import { type LiquifyField, smoothField, smoothSteps } from '../../warp/field';
import type { ReadBox } from '../../warp/read';
import { type Around, type FaceMap, type FaceShape, faceMap } from './map';
import { faceParts, type Point } from './points';

/*
 * What a face's settings do to a picture, as the field it is read through
 * (`warp/`): where the face shows each place is asked of its rules
 * (`map.ts`) over the part of the picture they are felt in, so a small face
 * in a large photo is bent as finely as a large one. Pure.
 */

/** Cells of the field's longer side over the part of the picture that moves. */
const SIDE = 1024;

/** And how near each of them is to what the rules say, in cells. */
const WITHIN = 0.03;

/** A field over a part of a picture alone: `box`, in its pixels. */
export type FieldOnBox = { box: ReadBox; field: LiquifyField };

const readsFrom =
  ({ shows }: Pick<FaceMap, 'shows'>, left: number, top: number) =>
  (q: Point): Point => {
    const from = shows({ x: q.x + left, y: q.y + top });
    return { x: from.x - q.x - left, y: from.y - q.y - top };
  };

/** The whole pixels of a `width` × `height` picture within `round`; null when none are. */
export function pixelsIn(
  round: Around,
  width: number,
  height: number,
): ReadBox | null {
  const box = {
    left: Math.max(0, Math.floor(round.left)),
    top: Math.max(0, Math.floor(round.top)),
    right: Math.min(width, Math.ceil(round.right)),
    bottom: Math.min(height, Math.ceil(round.bottom)),
  };
  return box.right > box.left && box.bottom > box.top ? box : null;
}

/**
 * The field a face's settings make on an image of `width` × `height` (any
 * scale: the points are 0–1 of the image), over the part they are felt in.
 * Null when nothing moves, or the face has no points.
 */
export function* faceBendSteps(
  points: readonly number[],
  shape: FaceShape,
  width: number,
  height: number,
  side = SIDE,
): Steps<FieldOnBox | null> {
  const map = faceMap(points, shape, width, height);
  const box = map && pixelsIn(map.round, width, height);
  if (!map || !box) return null;
  const wide = box.right - box.left;
  const high = box.bottom - box.top;
  const all = { left: 0, top: 0, right: wide, bottom: high };
  const from = readsFrom(map, box.left, box.top);
  const field = yield* smoothSteps(wide, high, all, from, {
    side,
    within: WITHIN,
  });
  return field && { box, field };
}

/** The same, in one go. */
export const faceBend = (
  ...of: Parameters<typeof faceBendSteps>
): FieldOnBox | null => finish(faceBendSteps(...of));

/** The same over the whole picture. */
export function faceField(
  points: readonly number[],
  shape: FaceShape,
  width: number,
  height: number,
): LiquifyField | null {
  const map = faceMap(points, shape, width, height);
  return map && smoothField(width, height, map.round, readsFrom(map, 0, 0));
}

/** How far a face's parts move, each the most any of its points does, in % of the face's width. */
export type FaceChange = {
  outline: number;
  eyes: number;
  nose: number;
  mouth: number;
};

/**
 * How far the settings move the face's outline, eyes, nose and mouth, on an
 * image of `width` × `height`: what a change amounts to, for checks and for
 * telling an agent (a smile moves the mouth, not the outline).
 */
export function faceChange(
  points: readonly number[],
  shape: FaceShape,
  width: number,
  height: number,
): FaceChange {
  const parts = faceParts(points, width, height);
  const map = faceMap(points, shape, width, height);
  if (!parts || !map) return { outline: 0, eyes: 0, nose: 0, mouth: 0 };
  const most = (part: readonly Point[]) => {
    const moved = Math.max(
      ...part.map((p) => {
        const to = map.goes(p);
        return Math.hypot(to.x - p.x, to.y - p.y);
      }),
    );
    return Math.round((moved / (2 * map.face.a)) * 1000) / 10;
  };
  return {
    outline: most(parts.oval),
    eyes: most(parts.eyes.flat()),
    nose: most(parts.nostrils),
    mouth: most(parts.lips),
  };
}
