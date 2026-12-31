import type { PhotoDocument, Step } from '@photo/doc';
import { strokesOf } from '@photo/doc';
import {
  copiesFrom,
  type PlaneEdges,
  type Size,
  type Stroke,
} from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/** A stroke's first point, in pixels of the picture. */
export const startOf = ({ points }: Stroke, frame: Size): XY => ({
  x: points[0] * frame.width,
  y: points[1] * frame.height,
});

/** How wide a stroke is, in pixels of the picture. */
export const widthOf = ({ size }: Stroke, { width, height }: Size) =>
  (size * Math.min(width, height)) / 100;

/** The mark of a stroke painted before: on its edge, so what it changed isn't under it. */
export function dotOf(stroke: Stroke, frame: Size): XY {
  const { x, y } = startOf(stroke, frame);
  const r = (widthOf(stroke, frame) / 2) * Math.SQRT1_2;
  return { x: x + r, y: y - r };
}

export type Dot = { stepId: string; index: number; at: XY };

/** The marks of the strokes some layers have. */
export const dotsOf = (steps: readonly Step[], frame: Size): Dot[] =>
  steps.flatMap((step) =>
    strokesOf(step).flatMap((stroke, index) =>
      stroke.erase
        ? []
        : [{ stepId: step.id, index, at: dotOf(stroke, frame) }],
    ),
  );

/** The one of `places` nearest to `at` and within `reach` of it. */
export function nearest<P extends { at: XY }>(
  places: readonly P[],
  at: XY,
  reach: number,
): P | null {
  let best: P | null = null;
  let least = reach;
  for (const each of places) {
    const far = Math.hypot(each.at.x - at.x, each.at.y - at.y);
    if (far > least) continue;
    least = far;
    best = each;
  }
  return best;
}

/** Where a stroke copies from, for its first point; null when that isn't told. */
export const fromOf = ({ from }: Stroke, frame: Size): XY | null =>
  from ? { x: from.x * frame.width, y: from.y * frame.height } : null;

/** Whether all a stroke copies is past the picture's edges, along a plane or not. */
export function isSourceOut(
  stroke: Stroke,
  frame: Size,
  plane?: PlaneEdges,
): boolean {
  const back = copiesFrom(stroke, frame, { plane });
  if (!back) return false;
  const r = widthOf(stroke, frame) / 2;
  const { points } = stroke;
  const round = [-r, 0, r];
  for (let i = 0; i + 1 < points.length; i += 2) {
    const [px, py] = [points[i] * frame.width, points[i + 1] * frame.height];
    for (const dx of round) {
      for (const dy of round) {
        const [x, y] = back([px + dx, py + dy]);
        if (x > 0 && y > 0 && x < frame.width && y < frame.height) return false;
      }
    }
  }
  return true;
}

export type { PhotoDocument };
