import {
  curvaturePath,
  type PathEnd,
  type PathPoint,
  type PathXY,
  type Subpath,
} from '@photo/engine';

/** How a line is drawn: with handles, or smooth through what is pressed. */
export type Way = 'pen' | 'curvature';

/** A point put by hand; with the curvature tool, `corner` where the line breaks. */
export type DrawnPoint = PathPoint & { corner?: boolean };

/** The open end of a path a line goes on from. */
export type From = { stepId: string; subpath: number; end: PathEnd };

/**
 * One thing done with the pen, an undo of its own until the line is
 * finished: a point put (the first may be the end of a path it goes on
 * from), one changed since, or the line closed (the way it comes in to the
 * first point). Places are 0–1 of the picture.
 */
export type Piece =
  | { add: DrawnPoint; from?: From }
  | { put: number; point: DrawnPoint }
  | { close: true; into?: PathXY };

export type Drawn = {
  points: readonly DrawnPoint[];
  from: From | null;
  closed: boolean;
};

/** What the pieces have come to. */
export function drawnOf(pieces: readonly unknown[]): Drawn {
  const points: DrawnPoint[] = [];
  let from: From | null = null;
  let closed = false;
  for (const piece of pieces as readonly Piece[]) {
    if ('add' in piece) {
      from ??= piece.from ?? null;
      points.push(piece.add);
    } else if ('put' in piece) {
      points[piece.put] = piece.point;
    } else {
      closed = true;
      if (piece.into && points[0]) {
        points[0] = { ...points[0], in: piece.into };
      }
    }
  }
  return { points, from, closed };
}

/** The line through the points, in units even both ways (pixels). */
export function lineThrough(
  way: Way,
  points: readonly DrawnPoint[],
  closed: boolean,
): Subpath {
  if (way === 'curvature') return curvaturePath(points, closed);
  return { closed, points: [...points] };
}
