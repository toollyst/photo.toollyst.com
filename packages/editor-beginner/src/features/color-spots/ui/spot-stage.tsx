'use client';

import { type ToolStageProps, useT } from '@photo/editor';
import type { FreeformPoint } from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { between } from '../../../shared/lib/stage/places';
import { ColorPointsStage } from '../../../shared/ui/stage/color-points-stage';
import {
  addSpot,
  putSpots,
  removeSpots,
  spotsNow,
  useSpots,
} from '../model/spots';

/** Steps round the ring that shows how far a color reaches. */
const ROUND = 48;

/** The colors put on the photo, each where it is. */
export function SpotStage({ photoId }: ToolStageProps) {
  const t = useT();
  const spots = useSpots(photoId);
  if (!spots) return null;
  const { stepId, frame, points } = spots;
  const { width, height } = frame;
  const short = Math.min(width, height);
  const out = ({ x, y }: XY) => ({ x: x * width, y: y * height });
  const ring = (point: FreeformPoint) => {
    const middle = out(point);
    const reach = (short * Math.max(1, point.spread)) / 100;
    return Array.from({ length: ROUND + 1 }, (_, i) => {
      const turn = (i / ROUND) * 2 * Math.PI;
      return {
        x: middle.x + Math.cos(turn) * reach,
        y: middle.y + Math.sin(turn) * reach,
      };
    });
  };
  return (
    <ColorPointsStage
      photoId={photoId}
      colors={{
        stepId,
        frame,
        points,
        out,
        into: ({ x, y }) => ({ x: x / width, y: y / height }),
        ring,
        spreadTo: (point, hand) =>
          Math.min(100, Math.max(1, (100 * between(hand, out(point))) / short)),
        now: () => spotsNow(photoId)?.points ?? null,
        put: (next) => putSpots(photoId, next),
        add: (at) => addSpot(photoId, at),
        remove: () => removeSpots(photoId),
      }}
      words={{
        label: t('Put colors on the photo'),
        about: t(
          'Comma and period go from color to color, the arrow keys move the one picked, and Delete takes it away.',
        ),
      }}
    />
  );
}
