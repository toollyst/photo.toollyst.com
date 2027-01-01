/*
 * Where a shape's outline runs, around 0,0 in a w×h box: drawn by the
 * renderer on a canvas and written by SVG export, through the same calls.
 */

import type { RoundedCorner } from '../define';

/** What a canvas context, a Path2D and the SVG path writer all can do. */
export type ShapeTracer = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation: number,
    start: number,
    end: number,
  ): void;
  roundRect(x: number, y: number, w: number, h: number, r: number): void;
  closePath(): void;
};

type Ctx = ShapeTracer;

/** Points around the box's ellipse, from the top, clockwise. */
function around(
  ctx: Ctx,
  count: number,
  w: number,
  h: number,
  radius: (index: number) => number,
) {
  for (let index = 0; index < count; index++) {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    const r = radius(index);
    const x = Math.cos(angle) * (w / 2) * r;
    const y = Math.sin(angle) * (h / 2) * r;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** A speech bubble: a rounded body over a tail at the lower left. */
function bubble(ctx: Ctx, w: number, h: number, corner: number) {
  const body = h * 0.78;
  const left = -w / 2;
  const top = -h / 2;
  const right = w / 2;
  const bottom = top + body;
  const r = Math.min(corner, body / 2, w / 2);
  const tailLeft = left + w * 0.18;
  const tailRight = left + w * 0.38;
  ctx.moveTo(left + r, top);
  ctx.arcTo(right, top, right, bottom, r);
  ctx.arcTo(right, bottom, left, bottom, r);
  ctx.lineTo(tailRight, bottom);
  ctx.lineTo(left + w * 0.12, h / 2);
  ctx.lineTo(tailLeft, bottom);
  ctx.arcTo(left, bottom, left, top, r);
  ctx.arcTo(left, top, right, top, r);
  ctx.closePath();
}

/** An arrow pointing right across the box; the box's rotation turns it. */
function arrow(ctx: Ctx, w: number, h: number) {
  const head = Math.min(w * 0.45, h);
  const shaft = h * 0.2;
  const neck = w / 2 - head;
  ctx.moveTo(-w / 2, -shaft);
  ctx.lineTo(neck, -shaft);
  ctx.lineTo(neck, -h / 2);
  ctx.lineTo(w / 2, 0);
  ctx.lineTo(neck, h / 2);
  ctx.lineTo(neck, shaft);
  ctx.lineTo(-w / 2, shaft);
  ctx.closePath();
}

type XY = { x: number; y: number };

/** How a corner is cut (Illustrator's Live Corners, Photoshop's shapes). */
export const CORNER_TYPES = ['round', 'inverted', 'chamfer'] as const;

/** What a shape's outline is drawn from. */
export type ShapeOutlineProps = {
  shape: string;
  points: number;
  depth: number;
  /** A rectangle's corners: alike (`radius`), or each its own. */
  corners?: string;
  radiusTopLeft?: number;
  radiusTopRight?: number;
  radiusBottomRight?: number;
  radiusBottomLeft?: number;
  cornerType?: string;
  /** An ellipse's pie: from this angle to that, counterclockwise from 3 o'clock, in degrees. */
  pieStart?: number;
  pieEnd?: number;
};

/**
 * A closed outline through `vertices` (clockwise) with each corner cut
 * `reach` along its two sides: rounded (the circle touching both sides
 * there), hollowed (a circle around the corner, Illustrator's inverted
 * round) or cut straight across (chamfer). Only moves, lines and arcTo, so
 * every tracer draws it alike.
 */
function cornered(
  ctx: Ctx,
  vertices: readonly XY[],
  type: string,
  reach: (index: number, turn: number, sides: number) => number,
) {
  const n = vertices.length;
  const at = (index: number) => vertices[(index + n) % n];
  const corners = vertices.map((v, index) => {
    const before = at(index - 1);
    const after = at(index + 1);
    const lin = Math.hypot(v.x - before.x, v.y - before.y) || 1;
    const lout = Math.hypot(after.x - v.x, after.y - v.y) || 1;
    const din = { x: (v.x - before.x) / lin, y: (v.y - before.y) / lin };
    const dout = { x: (after.x - v.x) / lout, y: (after.y - v.y) / lout };
    // The angle between the two sides at the corner.
    const cos = Math.max(-1, Math.min(1, -din.x * dout.x - din.y * dout.y));
    const angle = Math.acos(cos);
    const r = Math.max(0, reach(index, angle, Math.min(lin, lout)));
    return {
      v,
      cos,
      angle,
      r,
      entry: { x: v.x - din.x * r, y: v.y - din.y * r },
      exit: { x: v.x + dout.x * r, y: v.y + dout.y * r },
    };
  });
  ctx.moveTo(corners[0].entry.x, corners[0].entry.y);
  corners.forEach((corner, index) => {
    const { v, r, entry, exit, angle, cos } = corner;
    if (r > 1e-9 && angle > 1e-6 && Math.PI - angle > 1e-6) {
      if (type === 'chamfer') ctx.lineTo(exit.x, exit.y);
      else if (type === 'inverted') {
        // Where the circle around the corner's tangents meet.
        const k = 1 / (1 + cos);
        ctx.arcTo(
          v.x + (entry.x - v.x + exit.x - v.x) * k,
          v.y + (entry.y - v.y + exit.y - v.y) * k,
          exit.x,
          exit.y,
          r,
        );
      } else ctx.arcTo(v.x, v.y, exit.x, exit.y, r * Math.tan(angle / 2));
    }
    const next = corners[(index + 1) % n].entry;
    ctx.lineTo(next.x, next.y);
  });
  ctx.closePath();
}

/** The points `around` goes through. */
function aroundPoints(
  count: number,
  w: number,
  h: number,
  radius: (index: number) => number,
): XY[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    const r = radius(index);
    return {
      x: Math.cos(angle) * (w / 2) * r,
      y: Math.sin(angle) * (h / 2) * r,
    };
  });
}

/**
 * A rectangle's corners, each its own (% of the shorter side), or all
 * `corner` pixels; shrunk together where two would overlap along a side.
 */
export function rectCorners(
  props: ShapeOutlineProps,
  w: number,
  h: number,
  corner: number,
): number[] {
  const short = Math.min(w, h);
  const each =
    props.corners === 'each'
      ? [
          props.radiusTopLeft,
          props.radiusTopRight,
          props.radiusBottomRight,
          props.radiusBottomLeft,
        ].map((value) => ((Number(value) || 0) / 100) * short)
      : [corner, corner, corner, corner];
  const [tl, tr, br, bl] = each;
  const fit = Math.min(
    1,
    w / (tl + tr || 1),
    w / (bl + br || 1),
    h / (tl + bl || 1),
    h / (tr + br || 1),
  );
  return each.map((value) => value * fit);
}

/** The outline of a filled shape (not a line), in a w×h box around 0,0. */
export function traceShape(
  ctx: ShapeTracer,
  props: ShapeOutlineProps,
  w: number,
  h: number,
  corner: number,
) {
  const type = props.cornerType ?? 'round';
  // A polygon's or star's corners, cut `corner` along their sides at most
  // half way (a round one: the circle of that radius, where it fits).
  const pointy = (points: XY[]) =>
    cornered(ctx, points, type, (_index, angle, side) =>
      Math.min(
        type === 'round' ? corner / Math.tan(angle / 2) : corner,
        side / 2,
      ),
    );
  switch (props.shape) {
    case 'ellipse': {
      const start = Number(props.pieStart ?? 0);
      const end = Number(props.pieEnd ?? 360);
      const span = (((end - start) % 360) + 360) % 360;
      if (!span) {
        ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        break;
      }
      // A pie, counterclockwise on the picture from its start.
      const from = (-end * Math.PI) / 180;
      ctx.moveTo(0, 0);
      ctx.ellipse(0, 0, w / 2, h / 2, 0, from, from + (span * Math.PI) / 180);
      ctx.closePath();
      break;
    }
    case 'polygon':
      if (corner > 0) pointy(aroundPoints(props.points, w, h, () => 1));
      else around(ctx, props.points, w, h, () => 1);
      break;
    case 'star': {
      const depth = (index: number) => (index % 2 ? 1 - props.depth / 100 : 1);
      if (corner > 0) pointy(aroundPoints(props.points * 2, w, h, depth));
      else around(ctx, props.points * 2, w, h, depth);
      break;
    }
    case 'arrow':
      arrow(ctx, w, h);
      break;
    case 'bubble':
      bubble(ctx, w, h, corner);
      break;
    default: {
      if (props.corners !== 'each' && type === 'round') {
        ctx.roundRect(-w / 2, -h / 2, w, h, corner);
        break;
      }
      const reach = rectCorners(props, w, h, corner);
      cornered(
        ctx,
        [
          { x: -w / 2, y: -h / 2 },
          { x: w / 2, y: -h / 2 },
          { x: w / 2, y: h / 2 },
          { x: -w / 2, y: h / 2 },
        ],
        type,
        (index) => reach[index],
      );
    }
  }
}

const EACH = [
  ['radiusTopLeft', 'Top left corner'],
  ['radiusTopRight', 'Top right corner'],
  ['radiusBottomRight', 'Bottom right corner'],
  ['radiusBottomLeft', 'Bottom left corner'],
] as const;

/** The most a corner is rounded, % of the box's shorter side. */
const MOST = 50;

/**
 * The corners of a shape that are rounded by hand: a rectangle's four, each
 * its own or all alike, a speech bubble's last, and of a polygon or a star
 * the one on top, which all are like.
 */
export function shapeCorners(
  props: ShapeOutlineProps & { radius: number },
  { width: w, height: h }: { width: number; height: number },
): RoundedCorner[] {
  const all = (radius: number) => ({ radius });
  const same = { round: props.radius, most: MOST, all };
  if (props.shape === 'rect') {
    const apart = props.corners === 'each';
    return EACH.map(([prop, label], i) => {
      const [right, low] = [i === 1 || i === 2, i > 1];
      const alone = (round: number) => ({
        corners: 'each',
        // The others stay as round as they are.
        ...(apart
          ? {}
          : Object.fromEntries(EACH.map(([key]) => [key, props.radius]))),
        [prop]: round,
      });
      const round = apart ? Number(props[prop] ?? 0) : props.radius;
      return {
        label,
        at: { x: right ? w : 0, y: low ? h : 0 },
        inward: {
          x: (right ? -1 : 1) * Math.SQRT1_2,
          y: (low ? -1 : 1) * Math.SQRT1_2,
        },
        reach: Math.SQRT2,
        round,
        most: MOST,
        all: apart ? alone : all,
        alone,
      };
    });
  }
  if (props.shape === 'bubble') {
    const inward = { x: -Math.SQRT1_2, y: Math.SQRT1_2 };
    return [
      {
        label: 'Round corners',
        at: { x: w, y: 0 },
        inward,
        reach: Math.SQRT2,
        ...same,
      },
    ];
  }
  if (props.shape !== 'polygon' && props.shape !== 'star') return [];
  const star = props.shape === 'star';
  const [top, next] = aroundPoints(
    props.points * (star ? 2 : 1),
    w,
    h,
    (index) => (star && index % 2 ? 1 - props.depth / 100 : 1),
  );
  // Half the angle at the top: its two sides are alike.
  const half = Math.atan2(Math.abs(next.x - top.x), next.y - top.y);
  return [
    {
      label: 'Round corners',
      at: { x: w / 2, y: 0 },
      inward: { x: 0, y: 1 },
      reach: 1 / Math.max(0.05, Math.sin(half)),
      ...same,
    },
  ];
}
