import {
  type FreeformPoint,
  freeformAt,
  freeformSources,
  hexOfRgb,
} from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import {
  pickedNow,
  pickPoints,
} from '../../../shared/model/tools/picked-points';
import { type Graded, gradedNow, pointsOf, setGraded } from './on-photo';

/*
 * The points of a freeform gradient, each a color at a place of the shape's
 * box (0–1).
 */

export const inBox = ({ box }: Graded, { x, y }: XY): XY => ({
  x: x / box.width + 0.5,
  y: y / box.height + 0.5,
});
export const ofBox = ({ box }: Graded, { x, y }: XY): XY => ({
  x: (x - 0.5) * box.width,
  y: (y - 0.5) * box.height,
});

export const putPoints = (
  photoId: string,
  graded: Graded,
  points: readonly FreeformPoint[],
) => setGraded(photoId, graded, { fillPoints: points });

/** The colors picked changed as said. */
export function changePoints(
  photoId: string,
  change: (point: FreeformPoint) => FreeformPoint,
) {
  const graded = gradedNow(photoId);
  if (!graded) return;
  const picked = new Set(pickedNow(graded.stepId));
  putPoints(
    photoId,
    graded,
    pointsOf(graded).map((point, index) =>
      picked.has(index) ? change(point) : point,
    ),
  );
}

/** One more at a place of the box (0–1), in the color it has there; picked. Which it is. */
export function addPoint(photoId: string, graded: Graded, at: XY): number {
  const points = pointsOf(graded);
  const { width, height } = graded.box;
  const [r, g, b, a] = freeformAt(
    freeformSources(points, width, height),
    at.x * width,
    at.y * height,
  );
  const alpha = a || 1;
  const color = hexOfRgb(
    [r, g, b].map((part) => Math.round((part / alpha) * 255)),
  );
  putPoints(photoId, graded, [...points, { ...at, color, spread: 50 }]);
  pickPoints(graded.stepId, [points.length]);
  return points.length;
}

/** Those picked taken away; one always stays. */
export function removePoints(photoId: string) {
  const graded = gradedNow(photoId);
  if (!graded) return;
  const picked = new Set(pickedNow(graded.stepId));
  const left = pointsOf(graded).filter((_, index) => !picked.has(index));
  if (!left.length) return;
  putPoints(photoId, graded, left);
  pickPoints(graded.stepId, []);
}
