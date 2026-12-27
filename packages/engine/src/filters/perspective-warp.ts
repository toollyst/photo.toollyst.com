import type { Stroke } from '../core/types';
import { finish, type Steps } from '../selection/edging/plane';
import { applyH, fitHomography, type Homography } from '../stack/homography';
import { fieldSize, type LiquifyField } from '../warp/field';

/*
 * Photoshop's Perspective Warp: planes laid over the picture along what is
 * flat in it (a building's two walls), each a quad of four corners, then
 * the corners moved; each plane's part of the picture goes where its quad
 * went by the perspective (homography) between the two. What lies past
 * every plane follows the nearest one. Pure: a map from each pixel of the
 * result to where it reads the picture, the same at any size.
 */

type Point = [number, number];
export type Quad = [Point, Point, Point, Point];

export type WarpPlane = { from: Quad; to: Quad };

/** A quad of a stroke's first four points (0–1), in pixels; null with fewer. */
function quadOf(stroke: Stroke | undefined, width: number, height: number) {
  if (!stroke || stroke.points.length < 8) return null;
  const p = stroke.points;
  return [0, 1, 2, 3].map(
    (k): Point => [p[k * 2] * width, p[k * 2 + 1] * height],
  ) as Quad;
}

/**
 * The planes of a layout (each a stroke of four corners, clockwise from top
 * left, 0–1) and where their corners went (`warped`, the same order; a
 * plane not moved keeps its layout), in pixels.
 */
export function warpPlanes(
  layout: readonly Stroke[],
  warped: readonly Stroke[],
  width: number,
  height: number,
): WarpPlane[] {
  return layout.flatMap((stroke, i) => {
    const from = quadOf(stroke, width, height);
    if (!from) return [];
    return [{ from, to: quadOf(warped[i], width, height) ?? from }];
  });
}

/** Whether a point is inside a quad (even–odd). */
export function insideQuad(quad: Quad, x: number, y: number) {
  let on = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [xi, yi] = quad[i];
    const [xj, yj] = quad[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      on = !on;
    }
  }
  return on;
}

/**
 * `insideQuad` for a row of pixels (`y`, centers at y + 0.5) as whole
 * numbers: for each edge, how many pixels from the left it crosses (0 when
 * it doesn't span the row). A pixel x is inside when an odd number of the
 * counts are above x, exactly as `insideQuad` says, so a shader decides
 * the same side of an edge as the CPU's doubles do.
 */
export function quadRowCounts(
  quad: Quad,
  y: number,
  width: number,
): [number, number, number, number] {
  const py = y + 0.5;
  const counts: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [xi, yi] = quad[i];
    const [xj, yj] = quad[j];
    if (yi > py === yj > py) continue;
    // x + 0.5 < at for x below at − 0.5, exact in doubles.
    const at = ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    counts[i] = Math.max(0, Math.min(width, Math.ceil(at - 0.5)));
  }
  return counts;
}

/** From where to where a quad with no dents has a row of places at `y`: none when they are the same. */
function rowOf(quad: Quad, y: number): [number, number] {
  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [xi, yi] = quad[i];
    const [xj, yj] = quad[j];
    if (yi > y === yj > y) continue;
    const x = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    from = Math.min(from, x);
    to = Math.max(to, x);
  }
  return from < to ? [from, to] : [0, 0];
}

/** How far a point is from a quad's edges. */
function distance(quad: Quad, x: number, y: number) {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [ax, ay] = quad[j];
    const [bx, by] = quad[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
    );
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** Whether no plane's corners moved. */
export const isPlainWarp = (planes: readonly WarpPlane[]) =>
  planes.every(({ from, to }) =>
    from.every(
      ([x, y], k) => Math.abs(x - to[k][0]) + Math.abs(y - to[k][1]) < 1e-6,
    ),
  );

/**
 * Each plane's quad in the result and the perspective from it back to the
 * picture, in order (a pixel in none follows the nearest, the first on a
 * tie); planes whose perspective can't be fitted are left out. Null when
 * nothing moves.
 */
export function warpBacks(
  planes: readonly WarpPlane[],
): { quad: Quad; back: Homography }[] | null {
  if (!planes.length || isPlainWarp(planes)) return null;
  const usable = planes
    .map(({ from, to }) => ({
      quad: to,
      back: fitHomography(
        to.map(([ax, ay], k) => ({ ax, ay, bx: from[k][0], by: from[k][1] })),
      ),
    }))
    .filter((plane): plane is { quad: Quad; back: Homography } => !!plane.back);
  return usable.length ? usable : null;
}

/**
 * Where each pixel of a `width` × `height` result reads the picture, in
 * pixels (x, y pairs, row by row), as `remapPixels` reads it; null when
 * nothing moves.
 */
export function perspectiveWarpMap(
  planes: readonly WarpPlane[],
  width: number,
  height: number,
): Float32Array | null {
  const usable = warpBacks(planes);
  if (!usable) return null;
  const out = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    const py = y + 0.5;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      let back = usable.find(({ quad }) => insideQuad(quad, px, py))?.back;
      if (!back) {
        let near = Number.POSITIVE_INFINITY;
        for (const plane of usable) {
          const d = distance(plane.quad, px, py);
          if (d < near) {
            near = d;
            back = plane.back;
          }
        }
      }
      const [sx, sy] = applyH(back as Homography, px, py);
      const o = (y * width + x) * 2;
      out[o] = Number.isFinite(sx) ? sx : Number.NaN;
      out[o + 1] = Number.isFinite(sy) ? sy : Number.NaN;
    }
  }
  return out;
}

/** The unit square's corners, clockwise from the top left. */
const SQUARE: Quad = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

const through = (from: Quad, to: Quad) =>
  fitHomography(
    from.map(([ax, ay], k) => ({ ax, ay, bx: to[k][0], by: to[k][1] })),
  );

const near = (a: Point, b: Point) =>
  Math.abs(a[0] - b[0]) < 0.5 && Math.abs(a[1] - b[1]) < 0.5;

/** Places on an edge what is past the planes is told by. */
const BESIDE = 32;
/** Cells between the places it is worked out at. */
const STEP = 4;

/**
 * Where a place goes as many others do (`p` to `q`, x and y in turn), by
 * moving least squares: the affine map that fits them best, each counting
 * by 1/d⁴. `pinnedPoint` for hundreds of places, told in one go.
 */
function goneWith(
  p: Float64Array,
  q: Float64Array,
  x: number,
  y: number,
): Point {
  // Each on its own: taken out of arrays, these take seven times as long.
  let sw = 0;
  let sx = 0;
  let sy = 0;
  let su = 0;
  let sv = 0;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  let xu = 0;
  let xv = 0;
  let yu = 0;
  let yv = 0;
  for (let i = 0; i < p.length; i += 2) {
    const a = p[i] - x;
    const b = p[i + 1] - y;
    const d = a * a + b * b;
    if (d < 1e-6) return [q[i], q[i + 1]];
    const w = 1 / (d * d);
    const u = q[i] - x;
    const v = q[i + 1] - y;
    const wa = w * a;
    const wb = w * b;
    sw += w;
    sx += wa;
    sy += wb;
    su += w * u;
    sv += w * v;
    xx += wa * a;
    xy += wa * b;
    yy += wb * b;
    xu += wa * u;
    xv += wa * v;
    yu += wb * u;
    yv += wb * v;
  }
  const mx = sx / sw;
  const my = sy / sw;
  const mu = su / sw;
  const mv = sv / sw;
  const a = xx - mx * sx;
  const b = xy - mx * sy;
  const c = yy - my * sy;
  const det = a * c - b * b;
  const au = xu - mx * su;
  const bu = yu - my * su;
  const av = xv - mx * sv;
  const bv = yv - my * sv;
  // From the middle of them to the place, through the map.
  const across = (c * -mx + b * my) / det;
  const down = (b * mx - a * my) / det;
  return [x + mu + au * across + bu * down, y + mv + av * across + bv * down];
}

/**
 * Where a place in the result reads the picture when the planes meet as one
 * surface: each plane's part by its own perspective, two planes that share
 * an edge the same all along it (each alone puts what is on it elsewhere
 * once their uprights lean apart: 50 px on a building of 6000), and what is
 * past them all as those beside it go. Null when nothing moves.
 */
export function joinedPlanes(planes: readonly WarpPlane[]) {
  if (!planes.length || isPlainWarp(planes)) return null;
  const walls = planes.flatMap(({ from, to }) => {
    const back = through(to, from);
    const square = through(to, SQUARE);
    const onto = through(SQUARE, to);
    return back && square && onto ? [{ from, to, back, square, onto }] : [];
  });
  if (!walls.length) return null;
  type Wall = (typeof walls)[number];
  /** Which other wall has a wall's edge from corner k to the next. */
  const beside = walls.map((wall, i) =>
    [0, 1, 2, 3].map((k) => {
      const [a, b] = [k, (k + 1) % 4];
      return (
        walls.find(
          (other, j) =>
            j !== i &&
            [0, 1, 2, 3].some((m) => {
              const [c, d] = [m, (m + 1) % 4];
              const meets = (quad: 'from' | 'to') =>
                (near(wall[quad][a], other[quad][c]) &&
                  near(wall[quad][b], other[quad][d])) ||
                (near(wall[quad][a], other[quad][d]) &&
                  near(wall[quad][b], other[quad][c]));
              return meets('from') && meets('to');
            }),
        ) ?? null
      );
    }),
  );
  /** Where a place on wall i reads. */
  const on = (i: number, x: number, y: number): Point => {
    const wall: Wall = walls[i];
    const [sx, sy] = applyH(wall.back, x, y);
    let [cx, cy] = [0, 0];
    const [u, v] = applyH(wall.square, x, y);
    for (let k = 0; k < 4; k++) {
      const other = beside[i][k];
      if (!other) continue;
      // How far from the edge, 0–1, and the place on it beside this one.
      const off = Math.min(1, Math.max(0, [v, 1 - u, 1 - v, u][k]));
      const [ex, ey] = applyH(
        wall.onto,
        k === 1 ? 1 : k === 3 ? 0 : u,
        k === 0 ? 0 : k === 2 ? 1 : v,
      );
      const mine = applyH(wall.back, ex, ey);
      const theirs = applyH(other.back, ex, ey);
      const share = ((1 - off) ** 2 * (1 + 2 * off)) / 2;
      cx += (theirs[0] - mine[0]) * share;
      cy += (theirs[1] - mine[1]) * share;
    }
    return [sx + cx, sy + cy];
  };
  // What is past them goes as the places on their outer edges do.
  const p: Point[] = [];
  const q: Point[] = [];
  for (const [i, { to }] of walls.entries()) {
    for (let k = 0; k < 4; k++) {
      if (beside[i][k]) continue;
      const [a, b] = [to[k], to[(k + 1) % 4]];
      for (let n = 0; n <= BESIDE; n++) {
        const t = n / BESIDE;
        const at: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (p.some((each) => near(each, at))) continue;
        p.push(at);
        q.push(on(i, at[0], at[1]));
      }
    }
  }
  const [to, from] = [new Float64Array(p.flat()), new Float64Array(q.flat())];
  /** Which wall a place is on; −1 when it is past them all. */
  const wallAt = (x: number, y: number) =>
    walls.findIndex(({ to }) => insideQuad(to, x, y));
  const at = (x: number, y: number, wall = wallAt(x, y)): Point =>
    wall < 0 ? goneWith(to, from, x, y) : on(wall, x, y);
  return { walls, at };
}

/**
 * The field `joinedPlanes` makes on a `width` × `height` picture, a few rows
 * at a time. On one wall, and past them all, it is smooth: worked out every
 * few cells and filled in between; at every cell where two of them meet.
 */
export function* planesSteps(
  planes: readonly WarpPlane[],
  width: number,
  height: number,
  side?: number,
): Steps<LiquifyField | null> {
  const joined = joinedPlanes(planes);
  if (!joined) return null;
  const { width: fw, height: fh } = fieldSize(width, height, side);
  const [kx, ky] = [fw / width, fh / height];
  const dx = new Float32Array(fw * fh);
  const dy = new Float32Array(fw * fh);
  /** How far the place at a cell reads from, in cells. */
  const by = (x: number, y: number, wall: number): Point => {
    const [px, py] = [(x + 0.5) / kx, (y + 0.5) / ky];
    const [sx, sy] = joined.at(px, py, wall);
    return [(sx - px) * kx, (sy - py) * ky];
  };
  // Which wall each cell is on: a wall has one run of cells in each row.
  const walls = new Int8Array(fw * fh).fill(-1);
  for (const [wall, { to }] of [...joined.walls.entries()].reverse()) {
    for (let y = 0; y < fh; y++) {
      const [from, end] = rowOf(to, (y + 0.5) / ky);
      if (from >= end) continue;
      walls.fill(
        wall,
        y * fw + Math.min(fw, Math.max(0, Math.ceil(from * kx - 0.5))),
        y * fw + Math.min(fw, Math.max(0, Math.ceil(end * kx - 0.5))),
      );
    }
  }
  /** One that several of them have for a corner is told once. */
  const known = new Map<number, Point>();
  const corner = (x: number, y: number, wall: number): Point => {
    const key = y * fw + x;
    const was = known.get(key);
    if (was) return was;
    const now = by(x, y, wall);
    known.set(key, now);
    return now;
  };
  for (let top = 0; top < fh; top += STEP) {
    const bottom = Math.min(fh - 1, top + STEP);
    for (let left = 0; left < fw; left += STEP) {
      const right = Math.min(fw - 1, left + STEP);
      const wall = walls[top * fw + left];
      let one = true;
      for (let y = top; one && y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          if (walls[y * fw + x] !== wall) one = false;
        }
      }
      if (!one) {
        for (let y = top; y < Math.min(fh, top + STEP); y++) {
          for (let x = left; x < Math.min(fw, left + STEP); x++) {
            const o = y * fw + x;
            [dx[o], dy[o]] = by(x, y, walls[o]);
          }
        }
        continue;
      }
      const e = corner(left, top, wall);
      const f = corner(right, top, wall);
      const g = corner(left, bottom, wall);
      const h = corner(right, bottom, wall);
      for (let y = top; y < Math.min(fh, top + STEP); y++) {
        const v = (y - top) / Math.max(1, bottom - top);
        for (let x = left; x < Math.min(fw, left + STEP); x++) {
          const o = y * fw + x;
          const u = (x - left) / Math.max(1, right - left);
          dx[o] =
            (e[0] * (1 - u) + f[0] * u) * (1 - v) +
            (g[0] * (1 - u) + h[0] * u) * v;
          dy[o] =
            (e[1] * (1 - u) + f[1] * u) * (1 - v) +
            (g[1] * (1 - u) + h[1] * u) * v;
        }
      }
    }
    yield;
  }
  return { width: fw, height: fh, dx, dy, touched: [0, 0, fw - 1, fh - 1] };
}

/** The same, in one go. */
export const planesField = (
  planes: readonly WarpPlane[],
  width: number,
  height: number,
  side?: number,
) => finish(planesSteps(planes, width, height, side));
