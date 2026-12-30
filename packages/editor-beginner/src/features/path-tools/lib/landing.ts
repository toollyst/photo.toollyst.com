import { isStepOn, pathOnPicture, pathStepOf } from '@photo/doc';
import { type Photo, useStageAids } from '@photo/editor';
import type { PathXY, Size } from '@photo/engine';

/** What a point put or dragged lands on when it comes near. */
export type Landing = {
  /** The points of the other paths, in pixels of the photo. */
  points: readonly PathXY[];
  /** Upright lines, and level ones. */
  x: readonly number[];
  y: readonly number[];
  /** The space between the grid's lines while it shows; 0: none. */
  grid: number;
  /** A place the grid goes through. */
  zero: PathXY;
};

const NOWHERE: Landing = {
  points: [],
  x: [],
  y: [],
  grid: 0,
  zero: { x: 0, y: 0 },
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
  const guides = useStageAids.getState().guides ? (layout?.guides ?? []) : [];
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
    grid: grid ? grid.every / Math.max(1, grid.subdivisions) : 0,
    zero: layout?.zero ?? { x: 0, y: 0 },
  };
}

/** Where `at` lands, within `reach` pixels: a point, else a line each way. */
export function land(at: PathXY, landing: Landing, reach: number): PathXY {
  let best: PathXY | null = null;
  let far = reach;
  for (const point of landing.points) {
    const away = Math.hypot(point.x - at.x, point.y - at.y);
    if (away > far) continue;
    far = away;
    best = point;
  }
  if (best) return best;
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
  return {
    x: along(at.x, landing.x, landing.zero.x),
    y: along(at.y, landing.y, landing.zero.y),
  };
}
