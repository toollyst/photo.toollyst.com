'use client';

import type { Placement, Rect, Size, SnapScene } from '@photo/engine';
import { useRef, useState } from 'react';
import { follow } from '../../../entities/photo';
import { boxOn, flatAt } from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';

import { boundsOf } from '../lib/placed-items';
import { goesFree, snapSize } from '../lib/snap';
import { SnapMarks, type SnapMarksState } from './snap-marks';

type Resize = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** Which side of the box a handle pulls: −1, 0 or 1 on each axis. */
const SIGNS: Record<Resize, [number, number]> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

const POSITIONS: Record<Resize, string> = {
  nw: 'top-0 left-0 cursor-nwse-resize',
  n: 'top-0 left-1/2 cursor-ns-resize',
  ne: 'top-0 left-full cursor-nesw-resize',
  e: 'top-1/2 left-full cursor-ew-resize',
  se: 'top-full left-full cursor-nwse-resize',
  s: 'top-full left-1/2 cursor-ns-resize',
  sw: 'top-full left-0 cursor-nesw-resize',
  w: 'top-1/2 left-0 cursor-ew-resize',
};

/** Smallest box side while scaling, in screen pixels. */
const MIN_SIDE = 8;

/** How the box changed in a drag: from where it was to where it is, then turned. */
export type GroupChange = { from: Rect; to: Rect; rotation: number };

/** The box around several boxes, in 0–1 units of the image. */
export function groupBounds(items: readonly Placement[], image: Size): Rect {
  const rects = items.map((item) => boundsOf(item, image));
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

type Box = { x: number; y: number; w: number; h: number };

/**
 * Scales a box from one handle, the opposite side staying put (the middle
 * with Alt). Corners keep the proportions unless `free`.
 */
function scaled(
  handle: Resize,
  start: Box,
  point: { x: number; y: number },
  free: boolean,
  centered: boolean,
): Box {
  const [sx, sy] = SIGNS[handle];
  const cx = start.x + start.w / 2;
  const cy = start.y + start.h / 2;
  const side = (sign: number, at: number, from: number, size: number) => {
    if (!sign) return size;
    const anchor = centered ? from + size / 2 : sign > 0 ? from : from + size;
    return Math.max(MIN_SIDE, sign * (at - anchor) * (centered ? 2 : 1));
  };
  let w = side(sx, point.x, start.x, start.w);
  let h = side(sy, point.y, start.y, start.h);
  if (sx && sy && !free) {
    const k = Math.max(w / start.w, h / start.h);
    w = start.w * k;
    h = start.h * k;
  }
  const place = (
    sign: number,
    from: number,
    size: number,
    next: number,
    mid: number,
  ) =>
    !sign || centered ? mid - next / 2 : sign > 0 ? from : from + size - next;
  return {
    x: place(sx, start.x, start.w, w, cx),
    y: place(sy, start.y, start.h, h, cy),
    w,
    h,
  };
}

type GroupHandlesProps = {
  /** The boxes moved together, as drawn, in 0–1 units of the image. */
  items: Placement[];
  /** Their steps. */
  ids: readonly string[];
  image: Size;
  /** What a pulled side lands on, read as a drag begins (`TransformHandles`' own). */
  snap?: () => SnapScene | null;
  /** A drag begins: what it changes is measured from here. */
  onStart: () => void;
  onChange: (change: GroupChange) => void;
};

/**
 * One box around several items, as Illustrator draws around a selection:
 * its handles scale them all about the box (corners in proportion unless
 * Shift, Alt from the middle) and the knob above turns them. Dragging an
 * item inside moves them all; that is the picker's.
 */
export function GroupHandles({
  items,
  ids,
  image,
  snap,
  onStart,
  onChange,
}: GroupHandlesProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const scene = useRef<SnapScene | null>(null);
  const [marks, setMarks] = useState<SnapMarksState | null>(null);
  /** While turning: the box as it was, and how far it has turned. */
  const [turning, setTurning] = useState<{ box: Rect; angle: number } | null>(
    null,
  );
  if (!items.length) return null;
  const bounds = turning?.box ?? groupBounds(items, image);

  const drag =
    (
      update: (
        start: Box,
        point: { x: number; y: number },
        event: PointerEvent,
      ) => GroupChange,
      turns = false,
    ) =>
    (event: React.PointerEvent) => {
      const area = areaRef.current;
      if (!area || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = boxOn(area);
      const size = { width: rect.width || 1, height: rect.height || 1 };
      const start: Box = {
        x: bounds.x * size.width,
        y: bounds.y * size.height,
        w: bounds.width * size.width,
        h: bounds.height * size.height,
      };
      scene.current = turns ? null : (snap?.() ?? null);
      onStart();
      const move = (e: PointerEvent) => {
        const change = update(
          start,
          { x: flatAt(e).x - rect.left, y: flatAt(e).y - rect.top },
          e,
        );
        if (turns) setTurning({ box: bounds, angle: change.rotation });
        onChange(change);
      };
      follow(event, {
        of: ids,
        move,
        end: () => {
          setTurning(null);
          setMarks(null);
        },
      });
    };

  const toUnits = (box: Box, size: Size): Rect => ({
    x: box.x / size.width,
    y: box.y / size.height,
    width: box.w / size.width,
    height: box.h / size.height,
  });
  const areaSize = () => {
    const rect = areaRef.current && boxOn(areaRef.current);
    return { width: rect?.width || 1, height: rect?.height || 1 };
  };

  const startScale = (handle: Resize) =>
    drag((start, point, e) => {
      const size = areaSize();
      const from = toUnits(start, size);
      const to = toUnits(
        scaled(handle, start, point, e.shiftKey, e.altKey),
        size,
      );
      if (!scene.current || goesFree(e)) {
        setMarks(null);
        return { from, to, rotation: 0 };
      }
      const landed = snapSize(
        to,
        SIGNS[handle],
        { keep: !e.shiftKey, centered: e.altKey },
        scene.current,
        image,
        size.width / image.width,
      );
      setMarks(landed.marks);
      return { from, to: landed.rect, rotation: 0 };
    });

  const startTurn = drag((start, point, e) => {
    const cx = start.x + start.w / 2;
    const cy = start.y + start.h / 2;
    let degrees = (Math.atan2(point.y - cy, point.x - cx) * 180) / Math.PI + 90;
    if (degrees > 180) degrees -= 360;
    const nearest =
      Math.round(degrees / (e.shiftKey ? 15 : 90)) * (e.shiftKey ? 15 : 90);
    if (e.shiftKey || Math.abs(degrees - nearest) <= 4) degrees = nearest;
    const box = toUnits(start, areaSize());
    return { from: box, to: box, rotation: degrees };
  }, true);

  return (
    <div
      ref={areaRef}
      className="pointer-events-none absolute inset-0 touch-none select-none"
    >
      <SnapMarks marks={marks} />
      <div
        aria-hidden="true"
        data-testid="group-box"
        className="absolute outline-1 outline-brand outline-solid"
        style={{
          left: `${bounds.x * 100}%`,
          top: `${bounds.y * 100}%`,
          width: `${bounds.width * 100}%`,
          height: `${bounds.height * 100}%`,
          transform: turning ? `rotate(${turning.angle}deg)` : undefined,
        }}
      >
        {/* The turn knob, on a short stem above the top edge. */}
        <span
          aria-hidden="true"
          className="absolute bottom-full left-1/2 h-6 w-px -translate-x-1/2 bg-brand"
        />
        <span
          aria-hidden="true"
          data-testid="group-turn"
          onPointerDown={startTurn}
          className="pointer-events-auto absolute bottom-full left-1/2 grid size-7 -translate-x-1/2 -translate-y-4 cursor-grab place-items-center"
        >
          <span className="block size-3 rounded-full border border-brand bg-white shadow-sm" />
        </span>
        {(Object.keys(SIGNS) as Resize[]).map((handle) => (
          <span
            key={handle}
            aria-hidden="true"
            data-testid={`group-${handle}`}
            onPointerDown={startScale(handle)}
            className={cn(
              'pointer-events-auto absolute grid size-7 -translate-1/2 place-items-center',
              POSITIONS[handle],
            )}
          >
            <span
              className={cn(
                'block border border-brand bg-white shadow-sm',
                handle.length === 2 ? 'size-2.5' : 'size-2',
              )}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
