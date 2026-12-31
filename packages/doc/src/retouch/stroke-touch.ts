import type { PixelBox, Size, Stroke } from '@photo/engine';

/*
 * Whether two brush strokes touch, by their ways and how wide they are: not
 * by the boxes round them, which a long stroke fills with where it isn't.
 */

/** A stroke's way in pixels, with how far it reaches from it, cut into runs each with its box. */
export type Way = {
  points: Float64Array;
  reach: number;
  runs: { from: number; to: number; box: PixelBox }[];
};

/** Points of a way in each run. */
const RUN = 16;

/** A stroke's way on a picture `frame` big, reaching `reach` pixels each side of it. */
export function wayOf(
  { points }: Pick<Stroke, 'points'>,
  reach: number,
  { width, height }: Size,
): Way {
  const at = Float64Array.from(points, (n, i) => n * (i % 2 ? height : width));
  const count = at.length >> 1;
  const runs: Way['runs'] = [];
  for (let from = 0; from === 0 || from < count - 1; from += RUN) {
    const to = Math.min(count - 1, from + RUN);
    let [left, top, right, bottom] = [at[0], at[1], at[0], at[1]];
    for (let i = from; i <= to; i++) {
      const [x, y] = [at[i * 2], at[i * 2 + 1]];
      left = i === from ? x : Math.min(left, x);
      right = i === from ? x : Math.max(right, x);
      top = i === from ? y : Math.min(top, y);
      bottom = i === from ? y : Math.max(bottom, y);
    }
    runs.push({
      from,
      to,
      box: {
        x: left - reach,
        y: top - reach,
        width: right - left + 2 * reach,
        height: bottom - top + 2 * reach,
      },
    });
  }
  return { points: at, reach, runs };
}

/** How far apart two boxes are at the least along either side; 0 or less where they meet. */
const gapOf = (a: PixelBox, b: PixelBox) =>
  Math.max(
    a.x - (b.x + b.width),
    b.x - (a.x + a.width),
    a.y - (b.y + b.height),
    b.y - (a.y + a.height),
  );

/** The square of how far a point is from a line between two. */
function toLine(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long
    ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long))
    : 0;
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
}

/** Whether two lines cross. */
function cross(p: Float64Array, i: number, q: Float64Array, j: number) {
  const side = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    x: number,
    y: number,
  ) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const [ax, ay, bx, by] = [p[i], p[i + 1], p[i + 2], p[i + 3]];
  const [cx, cy, dx, dy] = [q[j], q[j + 1], q[j + 2], q[j + 3]];
  return (
    side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 &&
    side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0
  );
}

/** Whether two ways touch, as wide as each reaches. */
export function waysTouch(a: Way, b: Way): boolean {
  const near = (a.reach + b.reach) ** 2;
  for (const one of a.runs) {
    for (const two of b.runs) {
      if (gapOf(one.box, two.box) > 0) continue;
      for (let i = one.from; i <= Math.max(one.from, one.to - 1); i++) {
        const k = i * 2;
        const e = Math.min(one.to, i + 1) * 2;
        for (let j = two.from; j <= Math.max(two.from, two.to - 1); j++) {
          const m = j * 2;
          const f = Math.min(two.to, j + 1) * 2;
          const p = a.points;
          const q = b.points;
          if (
            toLine(p[k], p[k + 1], q[m], q[m + 1], q[f], q[f + 1]) <= near ||
            toLine(p[e], p[e + 1], q[m], q[m + 1], q[f], q[f + 1]) <= near ||
            toLine(q[m], q[m + 1], p[k], p[k + 1], p[e], p[e + 1]) <= near ||
            toLine(q[f], q[f + 1], p[k], p[k + 1], p[e], p[e + 1]) <= near ||
            (e > k && f > m && cross(p, k, q, m))
          ) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

/** Whether a way touches a box. */
export function wayMeets(way: Way, box: PixelBox): boolean {
  const { points, reach, runs } = way;
  const [right, bottom] = [box.x + box.width, box.y + box.height];
  return runs.some(({ from, to, box: round }) => {
    if (gapOf(round, box) > 0) return false;
    for (let i = from; i <= Math.max(from, to - 1); i++) {
      const [ax, ay] = [points[i * 2], points[i * 2 + 1]];
      const e = Math.min(to, i + 1) * 2;
      const [bx, by] = [points[e], points[e + 1]];
      // The nearest place of the line to the box, walked in small steps.
      const steps = Math.max(
        1,
        Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(1, reach)),
      );
      for (let s = 0; s <= steps; s++) {
        const x = ax + ((bx - ax) * s) / steps;
        const y = ay + ((by - ay) * s) / steps;
        const dx = Math.max(box.x - x, 0, x - right);
        const dy = Math.max(box.y - y, 0, y - bottom);
        if (dx * dx + dy * dy <= reach * reach) return true;
      }
    }
    return false;
  });
}
