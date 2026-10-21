// Illustrator's line tools as paths, in pixels: the Arc Segment, the
// Spiral, the Rectangular Grid and the Polar Grid. Pure: what is drawn is
// the path a layer keeps, open to edit point by point afterwards.

import type { PathPoint, PathXY, Subpath } from './vector-path';

/** A quarter circle's handles, as a part of its radius. */
const KAPPA = 0.5522847498;

const at = (a: PathXY, b: PathXY, t: number): PathXY => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

export type ArcOptions = {
  /** −100 (bowed in) to 100 (bowed out, to the corner); 50 a quarter ellipse, 0 straight. */
  slope?: number;
  /** Closed to the corner it turns about, a slice. */
  closed?: boolean;
  /** Leaves the start along the Y axis instead of the X axis. */
  alongY?: boolean;
};

/**
 * The Arc Segment tool: a curve from `from` to `to` that leaves along one
 * axis and arrives along the other, bowed as much as `slope` says.
 */
export function arcPath(
  from: PathXY,
  to: PathXY,
  { slope = 50, closed = false, alongY = false }: ArcOptions = {},
): Subpath {
  const s = Math.max(-100, Math.min(100, slope));
  // The corner it bows toward, and the one opposite, which it turns about.
  const out = alongY ? { x: from.x, y: to.y } : { x: to.x, y: from.y };
  const about = alongY ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
  const toward = s >= 0 ? out : about;
  const pull = Math.abs(s);
  const k =
    pull <= 50 ? (KAPPA * pull) / 50 : KAPPA + ((1 - KAPPA) * (pull - 50)) / 50;
  const points: PathPoint[] = [
    { ...from, out: at(from, toward, k) },
    { ...to, in: at(to, toward, k) },
  ];
  if (closed) points.push({ ...about });
  return { closed, points };
}

export type SpiralOptions = {
  /** 5–150: each quarter turn's radius as a % of the one before. */
  decay?: number;
  /** Quarter turns, 2–1000. */
  segments?: number;
  /** Turns clockwise (as seen) instead of counterclockwise. */
  clockwise?: boolean;
};

/**
 * The Spiral tool: quarter turns from `start`, round `center`, each
 * `decay` % of the last, the curve smooth through every joint.
 */
export function spiralPath(
  center: PathXY,
  start: PathXY,
  { decay = 80, segments = 10, clockwise = false }: SpiralOptions = {},
): Subpath {
  let radius = Math.hypot(start.x - center.x, start.y - center.y);
  if (radius === 0) return { closed: false, points: [{ ...start }] };
  const shrink = Math.max(0.05, Math.min(1.5, decay / 100));
  const count = Math.max(2, Math.min(1000, Math.round(segments)));
  // Screen y runs down: a clockwise turn as seen is +90° in its angles.
  const turn = clockwise ? Math.PI / 2 : -Math.PI / 2;
  let middle = { ...center };
  let angle = Math.atan2(start.y - middle.y, start.x - middle.x);
  const points: PathPoint[] = [{ ...start }];
  const sign = Math.sign(turn);
  for (let i = 0; i < count; i++) {
    const from = points[points.length - 1];
    const next = angle + turn;
    const end = {
      x: middle.x + radius * Math.cos(next),
      y: middle.y + radius * Math.sin(next),
    };
    // Tangents, the way it goes, a quarter circle's handles long.
    const handle = KAPPA * radius;
    from.out = {
      x: from.x - sign * Math.sin(angle) * handle,
      y: from.y + sign * Math.cos(angle) * handle,
    };
    points.push({
      ...end,
      in: {
        x: end.x + sign * Math.sin(next) * handle,
        y: end.y - sign * Math.cos(next) * handle,
      },
    });
    // The next quarter: smaller, about a middle on the same radius.
    const smaller = radius * shrink;
    middle = {
      x: end.x - smaller * Math.cos(next),
      y: end.y - smaller * Math.sin(next),
    };
    radius = smaller;
    angle = next;
  }
  return { closed: false, points };
}

/** Where `count` dividers fall across 0–1, bunched to one end by `skew` (−100–100). */
export function dividers(count: number, skew = 0): number[] {
  const n = Math.max(0, Math.min(200, Math.round(count)));
  const power = 1 + Math.min(100, Math.abs(skew)) / 50;
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    return skew > 0 ? t ** power : skew < 0 ? 1 - (1 - t) ** power : t;
  });
}

export type Box = { x: number; y: number; width: number; height: number };

export type GridOptions = {
  /** Lines across, top to bottom. */
  rows?: number;
  /** Lines down, left to right. */
  columns?: number;
  /** −100–100: the rows bunched toward the top (positive) or the bottom. */
  rowSkew?: number;
  /** −100–100: the columns bunched toward the left (positive) or the right. */
  columnSkew?: number;
  /** The box drawn round it too (Illustrator's Use Outside Rectangle As Frame). */
  frame?: boolean;
};

const line = (a: PathXY, b: PathXY): Subpath => ({
  closed: false,
  points: [{ ...a }, { ...b }],
});

/** The Rectangular Grid tool: lines across and down a box, and the box. */
export function gridPath(
  box: Box,
  {
    rows = 5,
    columns = 5,
    rowSkew = 0,
    columnSkew = 0,
    frame = true,
  }: GridOptions = {},
): Subpath[] {
  const { x, y, width, height } = box;
  const right = x + width;
  const bottom = y + height;
  const paths: Subpath[] = [];
  if (frame) {
    paths.push({
      closed: true,
      points: [
        { x, y },
        { x: right, y },
        { x: right, y: bottom },
        { x, y: bottom },
      ],
    });
  } else {
    // No frame: its edges as lines, as Illustrator draws them.
    paths.push(line({ x, y }, { x: right, y }));
    paths.push(line({ x, y: bottom }, { x: right, y: bottom }));
    paths.push(line({ x, y }, { x, y: bottom }));
    paths.push(line({ x: right, y }, { x: right, y: bottom }));
  }
  for (const t of dividers(rows, rowSkew)) {
    const across = y + height * t;
    paths.push(line({ x, y: across }, { x: right, y: across }));
  }
  for (const t of dividers(columns, columnSkew)) {
    const down = x + width * t;
    paths.push(line({ x: down, y }, { x: down, y: bottom }));
  }
  return paths;
}

/** An ellipse of four curves, from its right, clockwise as seen. */
export function ellipsePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): Subpath {
  const kx = KAPPA * rx;
  const ky = KAPPA * ry;
  return {
    closed: true,
    points: [
      {
        x: cx + rx,
        y: cy,
        in: { x: cx + rx, y: cy - ky },
        out: { x: cx + rx, y: cy + ky },
      },
      {
        x: cx,
        y: cy + ry,
        in: { x: cx + kx, y: cy + ry },
        out: { x: cx - kx, y: cy + ry },
      },
      {
        x: cx - rx,
        y: cy,
        in: { x: cx - rx, y: cy + ky },
        out: { x: cx - rx, y: cy - ky },
      },
      {
        x: cx,
        y: cy - ry,
        in: { x: cx - kx, y: cy - ry },
        out: { x: cx + kx, y: cy - ry },
      },
    ],
  };
}

export type PolarGridOptions = {
  /** Ellipses inside the outer one. */
  rings?: number;
  /** Lines out from the middle, evenly round from the right. */
  spokes?: number;
  /** −100–100: the rings bunched toward the middle (positive) or the edge. */
  ringSkew?: number;
  /** −100–100: the spokes bunched, going round. */
  spokeSkew?: number;
};

/** The Polar Grid tool: an ellipse filling the box, rings inside it, spokes out. */
export function polarGridPath(
  box: Box,
  { rings = 5, spokes = 5, ringSkew = 0, spokeSkew = 0 }: PolarGridOptions = {},
): Subpath[] {
  const rx = box.width / 2;
  const ry = box.height / 2;
  const cx = box.x + rx;
  const cy = box.y + ry;
  const paths: Subpath[] = [ellipsePath(cx, cy, rx, ry)];
  for (const t of dividers(rings, ringSkew)) {
    paths.push(ellipsePath(cx, cy, rx * t, ry * t));
  }
  const count = Math.max(0, Math.min(200, Math.round(spokes)));
  // Spokes split the turn: n of them at n even parts, bunched by the skew.
  const turns = count ? [0, ...dividers(count - 1, spokeSkew)] : [];
  for (const t of turns) {
    const angle = -t * Math.PI * 2;
    paths.push(
      line(
        { x: cx, y: cy },
        { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) },
      ),
    );
  }
  return paths;
}
