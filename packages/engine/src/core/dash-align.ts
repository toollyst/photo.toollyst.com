import { type Cubic, segmentCount, segmentOf } from './path-edit';
import { between, lengthTable, tAt } from './stroke-outline';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Illustrator's "align dashes to corners and path ends": each stretch of
 * the line between its corners (and its ends) gets a whole number of the
 * pattern, its lengths stretched or shrunk a little to fit, so a dash sits
 * across every corner and at both ends. The dashes come out as open
 * pieces of the line (pixels) to stroke solid; a piece across a corner
 * keeps the corner, so it is joined as the line's corners are. A dot (a
 * dash of nothing) is a piece from a point to itself. Plain math.
 */

/** A turn of more than this (radians) at a point is a corner. */
const CORNER = (2 * Math.PI) / 180;

const EPSILON = 1e-9;

const way = (from: PathXY, to: PathXY): PathXY | null => {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const length = Math.hypot(x, y);
  return length > EPSILON ? { x: x / length, y: y / length } : null;
};

/** The way a cubic heads as it starts, and as it ends. */
const startWay = ([p0, c1, c2, p3]: Cubic) =>
  way(p0, c1) ?? way(p0, c2) ?? way(p0, p3);
const endWay = ([p0, c1, c2, p3]: Cubic) =>
  way(c2, p3) ?? way(c1, p3) ?? way(p0, p3);

/** Whether the line turns where `before` ends and `after` starts. */
function turns(before: Cubic, after: Cubic) {
  const a = endWay(before);
  const b = startWay(after);
  if (!a || !b) return false;
  return (
    Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y)) > CORNER
  );
}

type Stretch = { curves: Cubic[]; tables: number[][]; length: number };

const stretchOf = (curves: Cubic[]): Stretch => {
  const tables = curves.map(lengthTable);
  return {
    curves,
    tables,
    length: tables.reduce((sum, table) => sum + table[table.length - 1], 0),
  };
};

/** The curves of a stretch from `from` to `to` along it. */
function piece({ curves, tables }: Stretch, from: number, to: number) {
  const out: Cubic[] = [];
  let start = 0;
  for (const [i, curve] of curves.entries()) {
    const length = tables[i][tables[i].length - 1];
    const a = from - start;
    const b = to - start;
    start += length;
    if (b <= 0 || a >= length || length <= EPSILON) continue;
    out.push(
      between(
        curve,
        tAt(tables[i], Math.max(a, 0)),
        tAt(tables[i], Math.min(b, length)),
      ),
    );
  }
  return out;
}

/** The point `distance` along a stretch. */
function pointOf(stretch: Stretch, distance: number): PathXY {
  if (distance <= EPSILON) return stretch.curves[0][0];
  return piece(stretch, 0, distance).at(-1)?.[3] ?? stretch.curves[0][0];
}

/**
 * The dashes of one stretch, fitted: whole patterns, the first dash split
 * so half of it starts the stretch and half ends it. Each dash as its
 * curves (none for a dot, with where it sits).
 */
function fitted(
  stretch: Stretch,
  dashes: readonly number[],
): { curves: Cubic[]; at: PathXY }[] {
  const pattern = dashes.reduce((sum, n) => sum + n, 0);
  if (pattern <= EPSILON || stretch.length <= EPSILON) return [];
  const times = Math.max(1, Math.round(stretch.length / pattern));
  const k = stretch.length / (times * pattern);
  const out: { curves: Cubic[]; at: PathXY }[] = [];
  let position = (-dashes[0] * k) / 2;
  let index = 0;
  // A long line in a fine pattern makes many pieces: enough is enough.
  while (position < stretch.length - EPSILON && out.length < 20000) {
    const length = dashes[index % dashes.length] * k;
    if (index % 2 === 0) {
      const from = Math.max(position, 0);
      const to = Math.min(position + length, stretch.length);
      out.push({
        curves: to - from > EPSILON ? piece(stretch, from, to) : [],
        at: pointOf(stretch, from),
      });
    }
    position += length;
    index++;
  }
  return out;
}

/** Cubics end to end as an open subpath; a point to itself when there are none. */
function subpathOf(curves: readonly Cubic[], at: PathXY): Subpath {
  if (!curves.length) {
    return {
      closed: false,
      points: [
        { x: at.x, y: at.y },
        { x: at.x, y: at.y },
      ],
    };
  }
  const points: PathPoint[] = [
    { x: curves[0][0].x, y: curves[0][0].y, out: curves[0][1] },
  ];
  for (const [i, curve] of curves.entries()) {
    const next = curves[i + 1];
    points.push({
      x: curve[3].x,
      y: curve[3].y,
      in: curve[2],
      ...(next ? { out: next[1] } : {}),
    });
  }
  return { closed: false, points };
}

/**
 * A line's dashes aligned to its corners and ends, as open pieces of it
 * (pixels) to stroke solid. `dashes`: dash and gap lengths in pixels.
 */
export function alignedDashes(
  path: PathData,
  dashes: readonly number[],
): PathData {
  if (dashes.length < 2) return path;
  return path.flatMap((subpath) => {
    const curves = Array.from(
      { length: segmentCount(subpath) },
      (_, i) => segmentOf(subpath, i) as Cubic,
    );
    if (!curves.length) return [];
    // Where the line turns: a corner between curve i − 1 and curve i.
    const corner = curves.map(
      (curve, i) =>
        (i > 0 || subpath.closed) &&
        turns(curves[(i - 1 + curves.length) % curves.length], curve),
    );
    // A closed line starts at a corner, so its stretches run corner to corner.
    const first = subpath.closed ? Math.max(0, corner.indexOf(true)) : 0;
    const ordered = [...curves.slice(first), ...curves.slice(0, first)];
    const cut = [...corner.slice(first), ...corner.slice(0, first)];
    const stretches: Cubic[][] = [];
    for (const [i, curve] of ordered.entries()) {
      if (i === 0 || cut[i]) stretches.push([]);
      stretches[stretches.length - 1].push(curve);
    }
    const runs = stretches.map((each) => fitted(stretchOf(each), dashes));
    // The dash across each corner: one piece from the half before it and
    // the half after.
    const pieces: { curves: Cubic[]; at: PathXY }[] = [];
    for (const [i, run] of runs.entries()) {
      const head = i > 0 && run.length ? run[0] : null;
      if (head && pieces.length) {
        const tail = pieces[pieces.length - 1];
        tail.curves = [...tail.curves, ...head.curves];
        pieces.push(...run.slice(1));
      } else {
        pieces.push(...run);
      }
    }
    if (subpath.closed && pieces.length > 1) {
      // Closed: the last half and the first are one dash too.
      const tail = pieces.pop() as { curves: Cubic[]; at: PathXY };
      pieces[0] = {
        curves: [...tail.curves, ...pieces[0].curves],
        at: tail.at,
      };
    }
    return pieces.map((each) => subpathOf(each.curves, each.at));
  });
}
