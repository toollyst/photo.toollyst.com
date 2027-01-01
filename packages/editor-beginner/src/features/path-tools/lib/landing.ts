import { isStepOn, pathOnPicture, pathStepOf } from '@photo/doc';
import { type Photo, useStageAids } from '@photo/editor';
import {
  ontoSlant,
  type PathXY,
  type Size,
  type Slant,
  type Touch,
  type Touchable,
  touchNear,
} from '@photo/engine';

import { touchablesOf } from '../../../shared/lib/stage/touching';

/** What a point put or dragged lands on when it comes near. */
export type Landing = {
  /** The points of the other paths, in pixels of the photo. */
  points: readonly PathXY[];
  /** Upright lines, and level ones. */
  x: readonly number[];
  y: readonly number[];
  /** The guides on a slant. */
  slants: readonly Slant[];
  /** The space between the grid's lines while it shows; 0: none. */
  grid: number;
  /** A place the grid goes through. */
  zero: PathXY;
  /** The outlines a straight line may touch, or stand square to. */
  outlines: readonly Touchable[];
};

const NOWHERE: Landing = {
  points: [],
  x: [],
  y: [],
  slants: [],
  grid: 0,
  zero: { x: 0, y: 0 },
  outlines: [],
};

/**
 * Only what is there to be met: other paths' points, the guides, the grid
 * that shows. Not where other layers' edges or middles happen to be: a line
 * drawn along something in the photo would move off it. `but` is the layer
 * whose points move.
 */
export function landingOf(
  photo: Photo | undefined,
  frame: Size,
  but?: string,
): Landing {
  const layout = photo?.layout;
  if (!photo || layout?.snap === false) return NOWHERE;
  const { guides: shown } = useStageAids.getState();
  const guides = shown ? (layout?.guides ?? []) : [];
  const grid = layout?.grid?.visible ? layout.grid : null;
  return {
    points: photo.steps.flatMap((step) =>
      step.id !== but && pathStepOf(photo, step.id) && isStepOn(photo, step)
        ? (pathOnPicture(photo, step.id, frame) ?? []).flatMap(({ points }) =>
            points.map(({ x, y }) => ({ x, y })),
          )
        : [],
    ),
    x: guides.flatMap(({ axis, at }) => (axis === 'x' ? at : [])),
    y: guides.flatMap(({ axis, at }) => (axis === 'y' ? at : [])),
    slants: shown ? (layout?.slants ?? []) : [],
    grid: grid ? grid.every / Math.max(1, grid.subdivisions) : 0,
    zero: layout?.zero ?? { x: 0, y: 0 },
    outlines: touchablesOf(photo, frame, but),
  };
}

/** How a place landed on an outline, when it did. */
export const touchOf = (place: PathXY | Touch): Touch | null =>
  'how' in place ? place : null;

/**
 * Where `at` lands, within `reach` pixels: a point, else, for a straight
 * line that comes from one of `from`, where it touches an outline or stands
 * square to it (the landing says how), else a line each way.
 */
export function land(
  at: PathXY,
  landing: Landing,
  reach: number,
  from: readonly PathXY[] = [],
): PathXY | Touch {
  let best: PathXY | null = null;
  let far = reach;
  for (const point of landing.points) {
    const away = Math.hypot(point.x - at.x, point.y - at.y);
    if (away > far) continue;
    far = away;
    best = point;
  }
  if (best) return best;
  for (const each of from) {
    const touch = touchNear(each, at, landing.outlines, reach);
    if (touch) return touch;
  }
  // A guide on a slant: the shortest way onto it.
  for (const slant of landing.slants) {
    const by = ontoSlant(at, slant);
    const away = Math.hypot(by.x, by.y);
    if (away > far) continue;
    far = away;
    best = { x: at.x + by.x, y: at.y + by.y };
  }
  const along = (value: number, lines: readonly number[], zero: number) => {
    const near = landing.grid
      ? [
          ...lines,
          zero + Math.round((value - zero) / landing.grid) * landing.grid,
        ]
      : lines;
    let on = value;
    let off = reach;
    for (const line of near) {
      if (Math.abs(line - value) > off) continue;
      off = Math.abs(line - value);
      on = line;
    }
    return on;
  };
  const straight = {
    x: along(at.x, landing.x, landing.zero.x),
    y: along(at.y, landing.y, landing.zero.y),
  };
  // The nearer of the two kinds.
  const off = Math.max(
    straight.x === at.x ? 0 : Math.abs(straight.x - at.x),
    straight.y === at.y ? 0 : Math.abs(straight.y - at.y),
  );
  return best && (!off || far <= off) ? best : straight;
}
