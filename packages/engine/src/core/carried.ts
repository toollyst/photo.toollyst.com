import { type Cubic, cubicAt, segmentCount, segmentOf } from './path/path-edit';
import type { PathData, PathXY } from './path/vector-path';

/** Places looked at along each segment, fewer in a drawing with many. */
const ALONG = 8;
const AT_MOST = 6000;
/** The most steps a move is taken in. */
const MOST = 32;

type Move = { from: PathXY; by: PathXY };

/** How each place along a path moves as its points do; null when they are not the same points. */
function movesOf(before: PathData, after: PathData): Move[] | null {
  if (before.length !== after.length) return null;
  const moves: Move[] = [];
  const segments = before.reduce((sum, each) => sum + segmentCount(each), 0);
  const along = Math.max(
    1,
    Math.min(ALONG, Math.floor(AT_MOST / Math.max(1, segments))),
  );
  const add = (a: PathXY, b: PathXY) =>
    moves.push({ from: a, by: { x: b.x - a.x, y: b.y - a.y } });
  for (let s = 0; s < before.length; s++) {
    const [was, now] = [before[s], after[s]];
    if (was.closed !== now.closed || was.points.length !== now.points.length) {
      return null;
    }
    was.points.forEach((point, i) => {
      add(point, now.points[i]);
    });
    for (let i = 0; i < segmentCount(was); i++) {
      const from = segmentOf(was, i) as Cubic;
      const to = segmentOf(now, i) as Cubic;
      for (let k = 1; k < along; k++) {
        add(cubicAt(from, k / along), cubicAt(to, k / along));
      }
    }
  }
  return moves;
}

/**
 * Places kept among a drawing's lines as its points are moved: each goes
 * the way the lines around it go, the nearer the more, so a line drawn past
 * a place takes it along and it stays on its side. `places` as they were
 * when points were added, taken away or cut. Units even both ways.
 */
export function carriedAlong(
  places: readonly PathXY[],
  before: PathData,
  after: PathData,
): PathXY[] {
  const moves = movesOf(before, after);
  const far = (moves ?? []).reduce(
    (most, { by }) => Math.max(most, Math.hypot(by.x, by.y)),
    0,
  );
  if (!moves || !far) return places.map(({ x, y }) => ({ x, y }));
  return places.map((place) => {
    let { x, y } = place;
    // Never further in one step than half the way to the nearest line that moves.
    let done = 0;
    for (let step = 0; step < MOST && done < 1; step++) {
      let sum = 0;
      let dx = 0;
      let dy = 0;
      let near = Number.POSITIVE_INFINITY;
      moves.forEach(({ from, by }) => {
        const away2 =
          (from.x + by.x * done - x) ** 2 + (from.y + by.y * done - y) ** 2;
        if (by.x || by.y) near = Math.min(near, away2);
        const weight = 1 / (away2 * away2 + 1e-12);
        sum += weight;
        dx += weight * by.x;
        dy += weight * by.y;
      });
      const left = MOST - step;
      const go = Math.min(
        1 - done,
        Math.max(Math.sqrt(near) / 2 / far, (1 - done) / left),
      );
      x += (dx / sum) * go;
      y += (dy / sum) * go;
      done += go;
    }
    return { x, y };
  });
}
