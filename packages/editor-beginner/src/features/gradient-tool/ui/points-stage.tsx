'use client';

import { useT } from '@photo/editor';
import { freeformReach, freeformSpread } from '@photo/engine';

import { between } from '../../../shared/lib/stage/places';
import { ColorPointsStage } from '../../../shared/ui/stage/color-points-stage';
import { type Graded, gradedNow, pointsOf } from '../model/on-photo';
import {
  addPoint,
  inBox,
  ofBox,
  putPoints,
  removePoints,
} from '../model/points';

/** Steps round the ring that shows how far a color spreads. */
const ROUND = 48;

/** A freeform gradient on the photo: its colors where they are on the shape. */
export function PointsStage({
  photoId,
  graded,
}: {
  photoId: string;
  graded: Graded;
}) {
  const t = useT();
  const { stepId, frame, out, into, box } = graded;
  const diagonal = Math.hypot(box.width, box.height);
  return (
    <ColorPointsStage
      photoId={photoId}
      colors={{
        stepId,
        frame,
        points: pointsOf(graded),
        out: (at) => out(ofBox(graded, at)),
        into: (at) => inBox(graded, into(at)),
        ring: (point) => {
          const middle = ofBox(graded, point);
          const reach = freeformReach(point.spread, diagonal);
          return Array.from({ length: ROUND + 1 }, (_, i) => {
            const turn = (i / ROUND) * 2 * Math.PI;
            return out({
              x: middle.x + Math.cos(turn) * reach,
              y: middle.y + Math.sin(turn) * reach,
            });
          });
        },
        spreadTo: (point, hand) =>
          freeformSpread(between(into(hand), ofBox(graded, point)), diagonal),
        now: () => {
          const now = gradedNow(photoId);
          return now && pointsOf(now);
        },
        put: (points) => {
          const now = gradedNow(photoId);
          if (now) putPoints(photoId, now, points);
        },
        add: (at) => addPoint(photoId, graded, at),
        remove: () => removePoints(photoId),
      }}
      words={{
        label: t('Put the gradient’s colors on the photo'),
        about: t(
          'Comma and period go from color to color, the arrow keys move the one picked, and Delete takes it away.',
        ),
      }}
    />
  );
}
