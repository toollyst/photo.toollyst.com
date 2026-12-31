import { arcCubics } from './arcs';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * How an outline is stroked, besides its color and width: its ends (caps),
 * its corners (joins, with a miter limit), its dashes, whether it sits on
 * the edge, inside or outside a closed shape, and the arrowheads at an open
 * line's ends. Worked out once, in pixels, for every way a stroke is drawn:
 * the canvas, SVG and PDF draw what these say, and Outline stroke turns the
 * same into filled outlines. Plain math.
 */

/** How an open line ends: flat at the end, a half circle past it, a half square past it. */
export const LINE_CAPS = ['butt', 'round', 'square'] as const;
export type LineCap = (typeof LINE_CAPS)[number];

/** How an outline turns a corner: sharp (up to the miter limit), round, cut off. */
export const LINE_JOINS = ['miter', 'round', 'bevel'] as const;
export type LineJoin = (typeof LINE_JOINS)[number];

/** Where an outline sits on a closed shape's edge. */
export const STROKE_ALIGNS = ['center', 'inside', 'outside'] as const;
export type StrokeAlign = (typeof STROKE_ALIGNS)[number];

/** What sits at an open line's end. */
export const ARROWHEADS = [
  'none',
  'triangle',
  'open',
  'circle',
  'square',
  'bar',
] as const;
export type Arrowhead = (typeof ARROWHEADS)[number];

/** The miter limit canvas, SVG and PDF all agree on when one is not given. */
export const MITER_LIMIT = 10;

/** A dot: a dash this short, with round ends, draws as a dot. */
const DOT = 0.001;

/**
 * Dash and gap lengths in pixels from the lengths a layer keeps (`custom`,
 * pairs of dash then gap, in any units already scaled to pixels): pairs of
 * nothing left out, a dash of nothing a dot (it needs round ends). Null for
 * a solid line: no gaps, or nothing at all.
 */
export function customDashes(lengths: readonly number[]): number[] | null {
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < lengths.length; i += 2) {
    const dash = Math.max(0, Number(lengths[i]) || 0);
    const gap = Math.max(0, Number(lengths[i + 1]) || 0);
    if (dash > 0 || gap > 0) pairs.push([dash, gap]);
  }
  if (!pairs.some(([, gap]) => gap > 0)) return null;
  return pairs.flatMap(([dash, gap]) => [dash > 0 ? dash : DOT, gap]);
}

/** Whether a pattern has dots, which only show with round ends. */
export const hasDots = (dashes: readonly number[] | null) =>
  !!dashes?.some((length, index) => index % 2 === 0 && length <= DOT);

const unit = (x: number, y: number): PathXY | null => {
  const length = Math.hypot(x, y);
  return length > 1e-9 ? { x: x / length, y: y / length } : null;
};

/**
 * Where an open subpath ends, and the way it points there (out of the
 * line): from the curve's handle, or the point before when it has none.
 */
function endOf(subpath: Subpath, end: 'start' | 'end') {
  const points =
    end === 'start' ? subpath.points : [...subpath.points].reverse();
  const at = points[0];
  if (!at) return null;
  for (let i = 1; i < points.length; i++) {
    const near: PathPoint = points[i];
    // The first point it heads to: its own handle, the next one's, the next one.
    const towards =
      i === 1
        ? ((end === 'start' ? at.out : at.in) ??
          (end === 'start' ? near.in : near.out) ??
          near)
        : near;
    const direction = unit(at.x - towards.x, at.y - towards.y);
    if (direction) return { at, direction };
  }
  return null;
}

/** A closed outline from points in the arrow's own frame: x along it, y across. */
const placed = (
  at: PathXY,
  d: PathXY,
  points: readonly [number, number][],
): Subpath => ({
  closed: true,
  points: points.map(([x, y]) => ({
    x: at.x + d.x * x - d.y * y,
    y: at.y + d.y * x + d.x * y,
  })),
});

/** A circle around `at`, as four quarter curves. */
function circle(at: PathXY, r: number): Subpath {
  const curves = arcCubics(at.x, at.y, r, r, 0, Math.PI * 2);
  const points: PathPoint[] = [{ x: at.x + r, y: at.y }];
  for (const [c1x, c1y, c2x, c2y, x, y] of curves) {
    const last = points[points.length - 1];
    last.out = { x: c1x, y: c1y };
    points.push({ x, y, in: { x: c2x, y: c2y } });
  }
  // The last point is the first again: its handle moves onto the first.
  const end = points.pop() as PathPoint;
  points[0].in = end.in;
  return { closed: true, points };
}

/**
 * One arrowhead at `at`, pointing along `d`, for a line `width` wide,
 * `scale` times its size: as Illustrator places them by default, past the
 * end (a triangle's base, a chevron's inside on it), a circle, square or
 * bar centred on it.
 */
function arrowhead(
  kind: Arrowhead,
  at: PathXY,
  d: PathXY,
  width: number,
  scale: number,
): Subpath | null {
  const s = width * scale;
  switch (kind) {
    case 'triangle':
      return placed(at, d, [
        [3 * s, 0],
        [0, 1.5 * s],
        [0, -1.5 * s],
      ]);
    case 'open': {
      // A chevron as thick as the line (or as the arrow is small), its inner
      // corner on the end.
      const long = 3 * s;
      const half = 1.5 * s;
      const arm = Math.hypot(long, half);
      const thick = Math.min(width, s);
      const inset = (thick * arm) / half;
      const back = (thick * arm) / long;
      const tip = long - inset;
      return placed(at, d, [
        [inset, 0],
        [-tip, half],
        [-tip, half - back],
        [0, 0],
        [-tip, -(half - back)],
        [-tip, -half],
      ]);
    }
    case 'circle':
      return circle(at, 1.5 * s);
    case 'square':
      return placed(at, d, [
        [1.5 * s, 1.5 * s],
        [-1.5 * s, 1.5 * s],
        [-1.5 * s, -1.5 * s],
        [1.5 * s, -1.5 * s],
      ]);
    case 'bar':
      return placed(at, d, [
        [s / 2, 2 * s],
        [-s / 2, 2 * s],
        [-s / 2, -2 * s],
        [s / 2, -2 * s],
      ]);
    default:
      return null;
  }
}

/**
 * The arrowheads at the ends of a path's open subpaths (in pixels), for a
 * line `width` pixels wide, `scale` (1: as designed) times their size: closed
 * outlines, filled in the line's color. Nothing for closed subpaths.
 */
export function arrowheads(
  path: PathData,
  {
    start,
    end,
    width,
    scale = 1,
    endScale = scale,
  }: {
    start: Arrowhead;
    end: Arrowhead;
    width: number;
    scale?: number;
    /** The end's own size; the start's when left out. */
    endScale?: number;
  },
): PathData {
  if ((start === 'none' && end === 'none') || width <= 0) return [];
  return path.flatMap((subpath) => {
    if (subpath.closed || subpath.points.length < 2) return [];
    return (['start', 'end'] as const).flatMap((which) => {
      const kind = which === 'start' ? start : end;
      const found = kind === 'none' ? null : endOf(subpath, which);
      const head =
        found &&
        arrowhead(
          kind,
          found.at,
          found.direction,
          width,
          which === 'start' ? scale : endScale,
        );
      return head ? [head] : [];
    });
  });
}
