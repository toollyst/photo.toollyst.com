'use client';

import { follow, useEscape, useStageView, useT } from '@photo/editor';
import { freeformReach, freeformSpread } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useState,
} from 'react';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { LANDS, pressAt } from '../../../shared/lib/stage/reach';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import { Dots, Line } from '../../../shared/ui/stage/path-dots';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { between, nearest } from '../lib/places';
import { type Graded, gradedNow, pointsOf } from '../model/on-photo';
import { letPointsGo, pickPoints, usePickedPoints } from '../model/picked';
import {
  addPoint,
  changePoints,
  inBox,
  ofBox,
  putPoints,
  removePoints,
} from '../model/points';
import { ColorDots } from './dots';
import { usePointKeys } from './use-point-keys';

/** Steps round the ring that shows how far a color spreads. */
const ROUND = 48;

/**
 * A freeform gradient on the photo: each color where it is, dragged where
 * it should be; a press on the shape puts one more there. The ring round
 * the one picked is how far it spreads, and is dragged too.
 */
export function PointsStage({
  photoId,
  graded,
}: {
  photoId: string;
  graded: Graded;
}) {
  const t = useT();
  const { stepId, frame, out, into, box } = graded;
  const view = useStageView((s) => s.views[photoId]);
  const points = pointsOf(graded);
  const picked = usePickedPoints(stepId, points.length);
  const [adds, setAdds] = useState(true);
  const places = points.map((point) => out(ofBox(graded, point)));
  const diagonal = Math.hypot(box.width, box.height);
  const one = picked.length === 1 ? picked[0] : -1;
  const middle = one >= 0 ? ofBox(graded, points[one]) : null;
  const reach = one >= 0 ? freeformReach(points[one].spread, diagonal) : 0;
  const ring = middle
    ? Array.from({ length: ROUND + 1 }, (_, i) => {
        const turn = (i / ROUND) * 2 * Math.PI;
        return out({
          x: middle.x + Math.cos(turn) * reach,
          y: middle.y + Math.sin(turn) * reach,
        });
      })
    : [];
  // What takes hold of the ring, at its right.
  const grip = ring[0];

  useEscape('work', letPointsGo);
  useEffect(() => () => void letPointsGo(), []);

  const press = (event: ReactPointerEvent<HTMLElement>) => {
    const {
      at: from,
      place,
      reach: near,
      finger,
      slop,
    } = pressAt(event, frame);
    const onRing = grip && nearest([grip], from, near) === 0;
    const hit = onRing ? -1 : nearest(places, from, near);
    const at = inBox(graded, into(from));
    const inside = at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1;
    let held = picked;
    if (hit >= 0) {
      held = event.shiftKey
        ? picked.includes(hit)
          ? picked.filter((index) => index !== hit)
          : [...picked, hit]
        : picked.includes(hit)
          ? picked
          : [hit];
      pickPoints(stepId, held);
    }
    const adding = !onRing && hit < 0 && inside;
    follow(event, {
      of: [stepId],
      slop: adding ? 0 : slop,
      start: () => {
        if (adding) held = [addPoint(photoId, graded, at)];
      },
      move: (moved) => {
        const hand = place(moved);
        if (finger) {
          showUnder(
            {
              at: hand,
              client: { x: moved.clientX, y: moved.clientY },
              keys: { shift: moved.shiftKey, alt: moved.altKey },
              trail: [],
              dragged: true,
              space: false,
            },
            '',
            frame,
          );
        }
        if (onRing && middle) {
          const spread = freeformSpread(between(into(hand), middle), diagonal);
          changePoints(photoId, (point) => ({
            ...point,
            spread: Math.round(spread * 10) / 10,
          }));
          return;
        }
        if (hit < 0 && !adding) return;
        const to = inBox(graded, into(hand));
        const by = { x: to.x - at.x, y: to.y - at.y };
        const now = gradedNow(photoId);
        if (!now) return;
        // From where they were as they were pressed, not a step at a time.
        putPoints(
          photoId,
          now,
          pointsOf(now).map((point, index) => {
            if (!held.includes(index)) return point;
            const was = points[index] ?? at;
            return { ...point, x: was.x + by.x, y: was.y + by.y };
          }),
        );
      },
      end: (done, moved) => {
        fingerGone();
        if (done && !moved && hit < 0 && !adding && !onRing) letPointsGo();
      },
    });
  };

  const move = (by: XY) =>
    changePoints(photoId, (point) => {
      const was = out(ofBox(graded, point));
      return {
        ...point,
        ...inBox(graded, into({ x: was.x + by.x, y: was.y + by.y })),
      };
    });
  usePointKeys({
    stepId,
    count: points.length,
    picked,
    onMove: move,
    onRemove: () => removePoints(photoId),
  });

  const onHover = (now: Over | null) => {
    if (!now) return;
    const at = inBox(graded, into(now.at));
    const near = LANDS.mouse * now.px;
    setAdds(
      at.x >= 0 &&
        at.x <= 1 &&
        at.y >= 0 &&
        at.y <= 1 &&
        nearest(places, now.at, near) < 0,
    );
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={adds ? crossCursor('M22 18v8M18 22h8') : crossCursor()}
      onPress={press}
      onHover={onHover}
      words={{
        label: t('Put the gradient’s colors on the photo'),
        about: t(
          'Comma and period go from color to color, the arrow keys move the one picked, and Delete takes it away.',
        ),
      }}
    >
      <OnPicture frame={frame}>
        <g data-gradient-points={points.length}>
          {grip ? (
            <>
              <Line
                d={`M${ring.map(({ x, y }) => `${x} ${y}`).join('L')}`}
                faint
              />
              <Dots places={[grip]} shape="square" small />
            </>
          ) : null}
          <ColorDots
            dots={points.map(({ color }, index) => ({
              at: places[index],
              color,
              picked: picked.includes(index),
            }))}
          />
        </g>
      </OnPicture>
    </PhotoSurface>
  );
}
