import { finish, type Steps } from '../../selection/edging/plane';
import { type LiquifyField, smoothField } from '../../warp/field';
import { type FieldOnBox, onBoxSteps } from '../../warp/on-box';
import { type FaceShape, faceMap } from './map';
import { faceParts, type Point } from './points';

/*
 * What a face's settings do to a picture, as the field it is read through
 * (`warp/`): where the face shows each place is asked of its rules
 * (`map.ts`) over the part of the picture they are felt in. Pure.
 */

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
  side?: number,
): Steps<FieldOnBox | null> {
  const map = faceMap(points, shape, width, height);
  return map && (yield* onBoxSteps(map.round, map.shows, width, height, side));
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
  return (
    map &&
    smoothField(width, height, map.round, (q) => {
      const from = map.shows(q);
      return { x: from.x - q.x, y: from.y - q.y };
    })
  );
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
