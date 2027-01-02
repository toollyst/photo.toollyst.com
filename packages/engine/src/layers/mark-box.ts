import { MITER_LIMIT } from '../core/path/stroke-style';
import type { Affine } from '../core/place/affine';
import { type Box, boxAround } from '../render/drawing';
import { PathRecorder } from './shape/to-path';
import {
  strokeReach,
  type VectorMark,
  type VectorStroke,
  type VectorTracer,
} from './vector';

/*
 * Worker only. Where on the picture a layer's marks land, and which of
 * them are drawn finely (`render/canvas.ts`'s `drawnFinely`), the same in
 * both engines.
 */

type XY = { x: number; y: number };

/** How far a transform stretches a length at most (its largest singular value). */
function stretchOf([a, b, c, d]: Affine): number {
  const sum = a * a + b * b + c * c + d * d;
  const det = a * d - b * c;
  return Math.sqrt(
    (sum + Math.sqrt(Math.max(0, sum * sum - 4 * det * det))) / 2,
  );
}

/** What a trace draws, its subpaths with their points. */
function traced(trace: (to: VectorTracer) => void) {
  const recorder = new PathRecorder();
  trace(recorder);
  return recorder.subpaths;
}

/** The points a trace runs through, its curves' handles too: what bounds it. */
function tracedPoints(trace: (to: VectorTracer) => void) {
  const points: XY[] = [];
  for (const subpath of traced(trace)) {
    for (const point of subpath.points) {
      points.push(point);
      if (point.in) points.push(point.in);
      if (point.out) points.push(point.out);
    }
  }
  return points;
}

/** The part of the picture a mark's fill may reach, in pixels. */
export const fillBox = (mark: VectorMark, transform: Affine) =>
  boxAround(tracedPoints(mark.trace), transform, 2);

/** The way from a point to the first of `to` that is elsewhere, in radians; null when none is. */
function wayTo(from: XY, ...to: (XY | null | undefined)[]): number | null {
  const at = to.find(
    (each) => each && Math.hypot(each.x - from.x, each.y - from.y) > 1e-6,
  );
  return at ? Math.atan2(at.y - from.y, at.x - from.x) : null;
}

/**
 * How far past its point a stroke's sharpest corner reaches, in halves of
 * its width, up to `limit` (past it a corner is cut off): a stroke may
 * have a limit of 100 and no corner that comes near it.
 */
function sharpest(trace: (to: VectorTracer) => void, limit: number): number {
  let most = 1;
  for (const { points, closed } of traced(trace)) {
    const count = points.length;
    points.forEach((point, i) => {
      if (!closed && (i === 0 || i === count - 1)) return;
      const before = points[(i + count - 1) % count];
      const after = points[(i + 1) % count];
      const back = wayTo(point, point.in, before.out, before);
      const on = wayTo(point, point.out, after.in, after);
      if (back === null || on === null) return;
      const reach = 1 / Math.abs(Math.sin((on - back) / 2));
      if (reach <= limit) most = Math.max(most, reach);
    });
  }
  return most;
}

/** The part of the picture a mark's outline may reach, in pixels. */
export function strokeBox(
  mark: VectorMark,
  stroke: VectorStroke,
  transform: Affine,
) {
  const miterLimit = sharpest(mark.trace, stroke.miterLimit ?? MITER_LIMIT);
  return boxAround(
    tracedPoints(mark.trace),
    transform,
    strokeReach({ ...stroke, miterLimit }) * stretchOf(transform) + 2,
  );
}

/** The longest side of what is drawn finely, in pixels: an icon's, a small ornament's. */
const SMALL = 256;

/** Of more marks than this none is drawn finely: each takes a canvas of its own. */
export const MANY_MARKS = 64;

/**
 * Whether what lands in `box` is drawn finely. A canvas counts how much of
 * an edge pixel a small shape full of corners covers by a few samples, and
 * in something this small every pixel is seen.
 */
export const isSmall = (box: Box | null): box is Box =>
  !!box && Math.max(box.width, box.height) <= SMALL;
