import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument } from '../document';
import { ownStep } from '../photo/own-steps';
import { TURN_TOOL } from '../photo/photo-side';

/*
 * How the photo is turned, as a person sees it. The layer (`transform`)
 * mirrors the picture first, turns it by quarters, then straightens it, so
 * a mirror asked for on the picture as it stands is another value once it
 * is turned: these say which.
 */

export type Turn = {
  /** Quarter turns, clockwise: 0, 90, 180 or 270. */
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  /** What it is straightened by, clockwise, in degrees. */
  angle: number;
};

type Point = { x: number; y: number };

/** The photo as it was taken. */
export const NOT_TURNED: Turn = {
  rotate: 0,
  flipH: false,
  flipV: false,
  angle: 0,
};

/** How a photo is turned by its own Rotate and flip, when that is on. */
export function turnOf(photo: Pick<PhotoDocument, 'steps' | 'groups'>): Turn {
  const step = ownStep(photo, TURN_TOOL);
  const tool = getTool(TURN_TOOL);
  if (!step?.enabled || !tool) return NOT_TURNED;
  const { rotate, flipH, flipV, angle } = valuesOf(tool, step);
  return {
    rotate: Number(rotate),
    flipH: !!flipH,
    flipV: !!flipV,
    angle: Number(angle),
  };
}

/** What a button does to the picture as it is seen. */
export type TurnBy = 'left' | 'right' | 'flip-horizontal' | 'flip-vertical';

/** How it is turned after a quarter turn or a mirror of what is seen. */
export function turnedBy(turn: Turn, by: TurnBy): Turn {
  if (by === 'left' || by === 'right') {
    const rotate = (turn.rotate + (by === 'right' ? 90 : 270)) % 360;
    return { ...turn, rotate };
  }
  // Turned on its side, what mirrors it across is the other mirror; and a
  // picture that leaned one way leans the other in the mirror.
  const across = (by === 'flip-horizontal') === (turn.rotate % 180 === 0);
  return {
    ...turn,
    angle: turn.angle ? -turn.angle : 0,
    ...(across ? { flipH: !turn.flipH } : { flipV: !turn.flipV }),
  };
}

/**
 * Where a point of the picture as it was taken (0–1) is after the quarter
 * turns and mirrors, 0–1 of the turned picture. Straightening aside.
 */
export function seenPoint({ rotate, flipH, flipV }: Turn, p: Point): Point {
  const x = flipH ? 1 - p.x : p.x;
  const y = flipV ? 1 - p.y : p.y;
  switch (rotate) {
    case 90:
      return { x: 1 - y, y: x };
    case 180:
      return { x: 1 - x, y: 1 - y };
    case 270:
      return { x: y, y: 1 - x };
    default:
      return { x, y };
  }
}

/** The other way: the point of the picture as it was taken that is seen there. */
export function takenPoint({ rotate, flipH, flipV }: Turn, p: Point): Point {
  const { x, y } = seenPoint(
    { ...NOT_TURNED, rotate: (360 - rotate) % 360 },
    p,
  );
  return { x: flipH ? 1 - x : x, y: flipV ? 1 - y : y };
}

/** Whether the picture as it is seen lies on its side of how it was taken. */
export const onItsSide = ({ rotate }: Pick<Turn, 'rotate'>): boolean =>
  rotate % 180 !== 0;
