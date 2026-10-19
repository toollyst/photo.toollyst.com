import { type Polyline, polylineOf } from './path-walk';
import type { PathData, PathXY, Subpath } from './vector-path';

/*
 * A stroke whose width changes along it, as Illustrator's Width tool and
 * width profiles draw it: a width at each place along each part of the
 * line (0 at its start, 1 at its end, around a closed one from its first
 * point), drawn as filled pieces: a four-sided piece for each short step,
 * a rounded wedge where the line turns, its ends capped. Every piece winds
 * the same way, so filled nonzero they make one shape however tightly the
 * line curves (a single offset outline folds over itself there). Plain
 * math, in pixels.
 */

export const WIDTH_PROFILES = [
  'uniform',
  'lens',
  'taper-start',
  'taper-end',
  'pinch',
  'custom',
] as const;
export type WidthProfile = (typeof WIDTH_PROFILES)[number];

/** A width point: at a place along the line (%), a share of its width (%). */
export type WidthPoint = { at: number; width: number };

export const MAX_WIDTH_POINTS = 32;
/** The widest a width point may make the line: five times as wide. */
export const MAX_WIDTH_SHARE = 500;

/**
 * The share of the line's width (1: as set) at `t` (0–1 along it). Width
 * points ease from one to the next and hold past the first and the last;
 * none is the width as set.
 */
export function widthAt(
  profile: WidthProfile,
  points: readonly WidthPoint[],
  t: number,
): number {
  switch (profile) {
    case 'lens':
      return Math.sin(Math.PI * t);
    case 'taper-start':
      return t;
    case 'taper-end':
      return 1 - t;
    case 'pinch':
      return 1 - 0.8 * Math.sin(Math.PI * t);
    case 'custom': {
      if (!points.length) return 1;
      const sorted = [...points].sort((a, b) => a.at - b.at);
      const at = t * 100;
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      if (at <= first.at) return first.width / 100;
      if (at >= last.at) return last.width / 100;
      const next = sorted.findIndex((point) => point.at > at);
      const a = sorted[next - 1];
      const b = sorted[next];
      const s = (at - a.at) / (b.at - a.at);
      const eased = s * s * (3 - 2 * s);
      return (a.width + (b.width - a.width) * eased) / 100;
    }
    default:
      return 1;
  }
}

/** Width points as stored: in range, in order along the line, at most 32. */
export function normalizeWidthPoints(value: readonly unknown[]): WidthPoint[] {
  return value
    .flatMap((each) => {
      const { at, width } = (each ?? {}) as Record<string, unknown>;
      return typeof at === 'number' &&
        typeof width === 'number' &&
        Number.isFinite(at) &&
        Number.isFinite(width)
        ? [
            {
              at: Math.round(Math.min(100, Math.max(0, at)) * 100) / 100,
              width:
                Math.round(
                  Math.min(MAX_WIDTH_SHARE, Math.max(0, width)) * 100,
                ) / 100,
            },
          ]
        : [];
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_WIDTH_POINTS);
}

/** Whether a profile draws the line other than at one width. */
export const isVariableWidth = (
  profile: WidthProfile,
  points: readonly WidthPoint[],
) =>
  profile !== 'uniform' &&
  (profile !== 'custom' || points.some((point) => point.width !== 100));

const EPSILON = 1e-6;
/** A turn under half a degree needs no wedge: the pieces meet. */
const MIN_TURN = Math.PI / 360;
/** Rounded parts are steps of at most 15°. */
const ARC_STEP = Math.PI / 12;

const area = (points: readonly PathXY[]) => {
  let twice = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    twice += a.x * b.y - b.x * a.y;
  });
  return twice / 2;
};

/** A closed piece, wound the one way every piece is. */
function piece(points: PathXY[]): Subpath | null {
  const size = area(points);
  if (Math.abs(size) < EPSILON) return null;
  return { closed: true, points: size > 0 ? points : points.reverse() };
}

/** Points at most `STEP` apart, so the width can change along straight steps too. */
const STEP = 2;

function densified({ xs, ys, sums, closed }: Polyline): Polyline {
  const out: Polyline = { xs: [xs[0]], ys: [ys[0]], sums: [0], closed };
  for (let i = 1; i < xs.length; i++) {
    const span = sums[i] - sums[i - 1];
    const parts = Math.max(1, Math.ceil(span / STEP));
    for (let k = 1; k <= parts; k++) {
      const f = k / parts;
      out.xs.push(xs[i - 1] + (xs[i] - xs[i - 1]) * f);
      out.ys.push(ys[i - 1] + (ys[i] - ys[i - 1]) * f);
      out.sums.push(sums[i - 1] + span * f);
    }
  }
  return out;
}

/**
 * The rim of a pen at a place along the line: the point of its edge whose
 * outward normal points at `angle` (radians, 0 along +x, y down), from the
 * pen's middle. `t` is the place (0–1 along part `part` of the path). A
 * round pen of radius r gives r·(cos, sin); an oval nib its own edge, so
 * the line's width depends on which way it runs (a calligraphic brush).
 */
export type Pen = (t: number, angle: number, part: number) => PathXY;

/** A round pen whose radius is `width × share(t)` / 2. */
const roundPen =
  (width: number, share: (t: number) => number): Pen =>
  (t, angle) => {
    const h = (width * Math.max(0, share(t))) / 2;
    return { x: h * Math.cos(angle), y: h * Math.sin(angle) };
  };

/**
 * `path` stroked `width` wide at its widest as set, `share(t)` of that at
 * each place, as filled pieces (nonzero). Open parts end as `cap` has it.
 */
export function variableStroke(
  path: PathData,
  width: number,
  share: (t: number) => number,
  cap: 'butt' | 'round' | 'square' = 'butt',
): PathData {
  return penStroke(path, roundPen(width, share), cap);
}

/**
 * `path` swept by `pen` (a convex pen, which may change along it), as
 * filled pieces (nonzero): the pen's two rim points across each step, the
 * rim between where the line turns, and at open ends the rim around the
 * end (`round`), a square past it as wide as the pen (`square`), or
 * nothing (`butt`). With a round pen it is a width that changes; with an
 * oval nib, a calligraphic stroke.
 */
export function penStroke(
  path: PathData,
  pen: Pen,
  cap: 'butt' | 'round' | 'square' = 'butt',
): PathData {
  const out: PathData = [];
  const add = (points: PathXY[]) => {
    const made = piece(points);
    if (made) out.push(made);
  };
  path.forEach((subpath, part) => {
    const line = polylineOf(subpath);
    if (!line) return;
    const { xs, ys, sums, closed } = densified(line);
    const length = sums[sums.length - 1];
    const count = xs.length;
    const ts = sums.map((sum) => sum / length);
    const rim = (i: number, angle: number) => pen(ts[i], angle, part);
    const reach = (i: number, angle: number) => {
      const r = rim(i, angle);
      return Math.hypot(r.x, r.y);
    };
    const way = (i: number) => {
      const dx = xs[i + 1] - xs[i];
      const dy = ys[i + 1] - ys[i];
      const size = Math.hypot(dx, dy);
      return { x: dx / size, y: dy / size };
    };
    const ways = Array.from({ length: count - 1 }, (_, i) => way(i));
    // A quarter turn from the way it runs.
    const side = ({ x, y }: PathXY) => ({ x: -y, y: x });
    const angleOf = ({ x, y }: PathXY) => Math.atan2(y, x);
    const at = (i: number, angle: number) => {
      const r = rim(i, angle);
      return { x: xs[i] + r.x, y: ys[i] + r.y };
    };
    ways.forEach((w, i) => {
      const n = angleOf(side(w));
      if (reach(i, n) + reach(i + 1, n) < EPSILON) return;
      add([at(i, n), at(i + 1, n), at(i + 1, n + Math.PI), at(i, n + Math.PI)]);
    });
    // Where it turns: the pen's rim around the outside of the corner.
    const turnAt = (i: number, before: PathXY, after: PathXY) => {
      const turn = Math.atan2(
        before.x * after.y - before.y * after.x,
        before.x * after.x + before.y * after.y,
      );
      if (Math.abs(turn) < MIN_TURN) return;
      // Turning one way, the other side is the outside.
      const sign = turn > 0 ? -1 : 1;
      const from = angleOf({
        x: side(before).x * sign,
        y: side(before).y * sign,
      });
      if (reach(i, from) < EPSILON) return;
      add([{ x: xs[i], y: ys[i] }, ...rimArc(i, from, turn)]);
    };
    const rimArc = (i: number, from: number, turn: number) => {
      const steps = Math.max(1, Math.ceil(Math.abs(turn) / ARC_STEP));
      return Array.from({ length: steps + 1 }, (_, k) =>
        at(i, from + (turn * k) / steps),
      );
    };
    for (let i = 1; i < count - 1; i++) turnAt(i, ways[i - 1], ways[i]);
    if (closed) {
      // Where the last step meets the first (the last point is the first).
      turnAt(count - 1, ways[ways.length - 1], ways[0]);
      return;
    }
    // Its ends.
    const ends: [number, PathXY][] = [
      [0, { x: -ways[0].x, y: -ways[0].y }],
      [count - 1, ways[ways.length - 1]],
    ];
    for (const [i, out] of ends) {
      if (cap === 'butt') continue;
      const n = side(out);
      const back = angleOf({ x: -n.x, y: -n.y });
      if (cap === 'round') {
        if (reach(i, back) >= EPSILON) add(rimArc(i, back, Math.PI));
        continue;
      }
      const h = reach(i, angleOf(n));
      if (h < EPSILON) continue;
      const off = (by: number) => ({
        x: xs[i] + n.x * by,
        y: ys[i] + n.y * by,
      });
      add([
        off(-h),
        off(h),
        { x: xs[i] + n.x * h + out.x * h, y: ys[i] + n.y * h + out.y * h },
        { x: xs[i] - n.x * h + out.x * h, y: ys[i] - n.y * h + out.y * h },
      ]);
    }
  });
  return out;
}
