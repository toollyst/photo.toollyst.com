'use client';

import { boxOn, cn, flatAt, follow, useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import type { PointerEvent } from 'react';

import { type At, middleOf } from '../lib/pose';

/** How far a press has taken it: moved, grown about its middle, or turned (degrees). */
export type Pull = { by: At } | { times: number } | { turn: number };

const CORNERS = [
  '-top-1 -left-1 cursor-nwse-resize',
  '-top-1 -right-1 cursor-nesw-resize',
  '-right-1 -bottom-1 cursor-nwse-resize',
  '-bottom-1 -left-1 cursor-nesw-resize',
];
const KNOB =
  "absolute border-[1.5px] border-brand bg-background pointer-coarse:size-4 pointer-coarse:before:absolute pointer-coarse:before:-inset-3.5 pointer-coarse:before:content-['']";

/**
 * A layer as it is at the moment shown, its outline with handles: dragged
 * it moves, by a corner it grows about its middle, by the knob it turns.
 * What that does is `start`'s to say, once at the press and then for every
 * move.
 */
export function PoseBox({
  corners,
  size,
  isMoveOnly = false,
  start,
}: {
  /** Where they are seen, 0–1 of the picture, from the top left round. */
  corners: readonly At[];
  size: Size;
  isMoveOnly?: boolean;
  start: () => (pull: Pull) => void;
}) {
  const t = useT();
  const middle = middleOf(corners);
  const side = (a: At, b: At) =>
    Math.hypot((b.x - a.x) * size.width, (b.y - a.y) * size.height);
  const angle =
    (Math.atan2(
      (corners[1].y - corners[0].y) * size.height,
      (corners[1].x - corners[0].x) * size.width,
    ) *
      180) /
    Math.PI;

  const drag =
    (how: (at: At, from: At) => Pull) => (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      const over = event.currentTarget.closest('[data-motion-over]');
      if (!over) return;
      const area = boxOn(over);
      const at = (pointer: { clientX: number; clientY: number }) => ({
        x: (flatAt(pointer).x - area.left) / area.width,
        y: (flatAt(pointer).y - area.top) / area.height,
      });
      const from = at(event);
      const pull = start();
      follow(event, {
        slop: 3,
        of: [],
        live: true,
        move: (pointer) => pull(how(at(pointer), from)),
      });
    };
  /** From the middle, in the picture's own pixels. */
  const reach = (at: At) => ({
    x: (at.x - middle.x) * size.width,
    y: (at.y - middle.y) * size.height,
  });
  const grow = drag((at, from) => {
    const was = reach(from);
    const is = reach(at);
    return {
      times: Math.hypot(is.x, is.y) / Math.max(1, Math.hypot(was.x, was.y)),
    };
  });
  const turn = drag((at, from) => {
    const was = reach(from);
    const is = reach(at);
    const by =
      ((Math.atan2(is.y, is.x) - Math.atan2(was.y, was.x)) * 180) / Math.PI;
    return { turn: by - Math.round(by / 360) * 360 };
  });

  return (
    <div
      data-pose-box
      title={t('Move it as it is at this moment')}
      onPointerDown={drag((at, from) => ({
        by: { x: at.x - from.x, y: at.y - from.y },
      }))}
      className="absolute cursor-move touch-none border-[1.5px] border-brand"
      style={{
        left: `${middle.x * 100}%`,
        top: `${middle.y * 100}%`,
        width: `${(side(corners[0], corners[1]) / size.width) * 100}%`,
        height: `${(side(corners[0], corners[3]) / size.height) * 100}%`,
        transform: `translate(-50%, -50%) rotate(${angle}deg)`,
      }}
    >
      {isMoveOnly ? null : (
        <>
          {CORNERS.map((corner, i) => (
            <span
              key={corner}
              data-pose-corner={i}
              onPointerDown={grow}
              className={cn(KNOB, 'size-2.5 rounded-xs', corner)}
            />
          ))}
          <span
            data-pose-turn
            onPointerDown={turn}
            className={cn(
              KNOB,
              '-top-7 left-1/2 size-3 -translate-x-1/2 cursor-grab rounded-full',
            )}
          />
        </>
      )}
    </div>
  );
}
