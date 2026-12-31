'use client';

import { follow, useEscape, useStageView } from '@photo/editor';
import type { FreeformPoint, Size } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useState,
} from 'react';

import { crossCursor } from '../../lib/stage/cross-cursor';
import type { XY } from '../../lib/stage/drag-on-stage';
import { nearest } from '../../lib/stage/places';
import { LANDS, pressAt } from '../../lib/stage/reach';
import { usePointKeys } from '../../lib/use/use-point-keys';
import {
  letPointsGo,
  pickPoints,
  usePickedPoints,
} from '../../model/tools/picked-points';
import { ColorDots } from './color-dots';
import { OnPicture } from './drawn-line';
import { fingerGone, showUnder } from './finger-loupe';
import { Dots, Line } from './path-dots';
import { type Over, PhotoSurface } from './photo-surface';

/** Where colors put on the photo are kept, and what is done to them. */
export type PlacedColors = {
  stepId: string;
  frame: Size;
  /** Each at a place of its box, 0–1. */
  points: readonly FreeformPoint[];
  /** A place of the box (0–1) on the photo, in its pixels, and back. */
  out: (at: XY) => XY;
  into: (at: XY) => XY;
  /** The line round how far one spreads, from its right, in the photo's pixels. */
  ring: (point: FreeformPoint) => readonly XY[];
  /** The spread that has that line under the hand. */
  spreadTo: (point: FreeformPoint, hand: XY) => number;
  /** As they are now, a drag of them on its way. */
  now: () => readonly FreeformPoint[] | null;
  put: (points: readonly FreeformPoint[]) => void;
  /** One more there, picked; which it is. */
  add: (at: XY) => number;
  /** Those picked taken away. */
  remove: () => void;
};

/**
 * Colors on the photo: each where it is, dragged where it should be; a press
 * puts one more there. The ring round the one picked is how far it spreads,
 * and is dragged too.
 */
export function ColorPointsStage({
  photoId,
  colors,
  words,
}: {
  photoId: string;
  colors: PlacedColors;
  words: { label: string; about: string };
}) {
  const { stepId, frame, out, into, points } = colors;
  const view = useStageView((s) => s.views[photoId]);
  const picked = usePickedPoints(stepId, points.length);
  const [adds, setAdds] = useState(true);
  const places = points.map(out);
  const one = picked.length === 1 ? points[picked[0]] : undefined;
  const ring = one ? colors.ring(one) : [];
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
    // Whichever is nearest: a small ring is within a finger of its own color.
    const taken = nearest(grip ? [...places, grip] : places, from, near);
    const onRing = taken === places.length;
    const hit = onRing ? -1 : taken;
    const at = into(from);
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
        if (adding) held = [colors.add(at)];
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
        const now = colors.now();
        if (!now) return;
        if (onRing && one) {
          const spread = Math.round(colors.spreadTo(one, hand) * 10) / 10;
          colors.put(
            now.map((point, index) =>
              picked.includes(index) ? { ...point, spread } : point,
            ),
          );
          return;
        }
        if (hit < 0 && !adding) return;
        const to = into(hand);
        const by = { x: to.x - at.x, y: to.y - at.y };
        // From where they were as they were pressed, not a step at a time.
        colors.put(
          now.map((point, index) => {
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

  const move = (by: XY) => {
    const now = colors.now();
    if (!now) return;
    colors.put(
      now.map((point, index) => {
        if (!picked.includes(index)) return point;
        const was = out(point);
        return { ...point, ...into({ x: was.x + by.x, y: was.y + by.y }) };
      }),
    );
  };
  usePointKeys({
    stepId,
    count: points.length,
    picked,
    onMove: move,
    onRemove: colors.remove,
  });

  const onHover = (now: Over | null) => {
    if (!now) return;
    const at = into(now.at);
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
      words={words}
    >
      <OnPicture frame={frame}>
        <g data-color-points={points.length}>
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
