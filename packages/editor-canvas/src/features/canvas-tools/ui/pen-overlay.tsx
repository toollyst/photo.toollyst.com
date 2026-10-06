'use client';

import { useT } from '@photo/editor';
import type { PathPoint, PathXY } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

/** A drag shorter than this (in CSS px) is a click: a corner, not a curve. */
const DRAG = 4;
/** How close (in CSS px) a click to the first point closes the path. */
const CLOSE = 10;

const mirror = (handle: PathXY, anchor: PathXY): PathXY => ({
  x: anchor.x * 2 - handle.x,
  y: anchor.y * 2 - handle.y,
});

/** SVG path data for points in 0–1 units, drawn at `size`. */
function pathData(
  points: PathPoint[],
  closed: boolean,
  size: { width: number; height: number },
) {
  const px = (p: PathXY) => `${p.x * size.width} ${p.y * size.height}`;
  if (!points.length) return '';
  let d = `M ${px(points[0])}`;
  const segments = closed ? points.length : points.length - 1;
  for (let i = 0; i < segments; i++) {
    const from = points[i];
    const to = points[(i + 1) % points.length];
    d +=
      from.out || to.in
        ? ` C ${px(from.out ?? from)} ${px(to.in ?? to)} ${px(to)}`
        : ` L ${px(to)}`;
  }
  return closed ? `${d} Z` : d;
}

/**
 * The pen, as in Illustrator: click for a corner, drag for a curve (its
 * handles mirror), click the first point to close the shape. Enter or a
 * double-click ends an open line; Backspace takes the last point back;
 * Escape (Move) drops it. Points are in 0–1 units of the picture.
 */
export function PenOverlay({
  color,
  onPath,
}: {
  color: string;
  onPath: (points: PathPoint[], closed: boolean) => void;
}) {
  const t = useT();
  const area = useRef<HTMLDivElement>(null);
  const [points, setPoints] = useState<PathPoint[]>([]);
  const [hover, setHover] = useState<PathXY | null>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  // The latest points, for the keys and the end of a drag.
  const latest = useRef(points);
  latest.current = points;

  const finish = (closed: boolean) => {
    const done = latest.current;
    setPoints([]);
    setHover(null);
    if (done.length >= 2) onPath(done, closed);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!latest.current.length) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(false);
      } else if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault();
        setPoints((now) => now.slice(0, -1));
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const pointOf = (event: { clientX: number; clientY: number }): PathXY => {
    const bounds = area.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    };
  };

  const nearFirst = (point: PathXY) => {
    const first = points[0];
    return (
      !!first &&
      points.length >= 2 &&
      Math.hypot(
        (point.x - first.x) * size.width,
        (point.y - first.y) * size.height,
      ) < CLOSE
    );
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    setSize({ width: bounds.width, height: bounds.height });
    const at = pointOf(event);
    if (nearFirst(at)) {
      finish(true);
      return;
    }
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const index = points.length;
    setPoints([...points, { x: at.x, y: at.y }]);
    const start = { x: event.clientX, y: event.clientY };
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG) return;
      const handle = pointOf(e);
      // Dragging pulls a curve out of the new point; the other side mirrors.
      setPoints((now) =>
        now.map((point, i) =>
          i === index
            ? { ...point, out: handle, in: mirror(handle, point) }
            : point,
        ),
      );
    };
    target.addEventListener('pointermove', move);
    target.addEventListener(
      'pointerup',
      () => target.removeEventListener('pointermove', move),
      { once: true },
    );
  };

  const last = points.at(-1);
  const closing = hover ? nearFirst(hover) : false;
  return (
    <div
      ref={area}
      role="application"
      aria-label={
        points.length === 1
          ? t(
              'Pen: 1 point. Click to add, drag for a curve, click the first point to close, Enter to end.',
            )
          : points.length
            ? t(
                'Pen: {count} points. Click to add, drag for a curve, click the first point to close, Enter to end.',
                { count: points.length },
              )
            : t('Pen: click to start a path, drag for a curve')
      }
      onPointerDown={onPointerDown}
      onPointerMove={(event) => {
        if (!event.buttons) setHover(pointOf(event));
      }}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={(event) => {
        event.preventDefault();
        // The double-click's second press added a point on top of the last.
        setPoints((now) => now.slice(0, -1));
        latest.current = latest.current.slice(0, -1);
        finish(false);
      }}
      className="absolute inset-0 z-10 cursor-crosshair touch-none select-none"
    >
      {points.length ? (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
          viewBox={`0 0 ${size.width} ${size.height}`}
        >
          <path
            d={pathData(points, false, size)}
            fill="none"
            stroke={color}
            strokeWidth={2}
          />
          {last && hover && !closing ? (
            <line
              x1={last.x * size.width}
              y1={last.y * size.height}
              x2={hover.x * size.width}
              y2={hover.y * size.height}
              stroke={color}
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
          ) : null}
          {points.map((point, index) => (
            <rect
              // biome-ignore lint/suspicious/noArrayIndexKey: points have no id but their place.
              key={index}
              x={point.x * size.width - 4}
              y={point.y * size.height - 4}
              width={8}
              height={8}
              className={
                index === 0 && closing
                  ? 'fill-brand stroke-white'
                  : 'fill-white stroke-brand'
              }
              strokeWidth={1.5}
            />
          ))}
        </svg>
      ) : null}
    </div>
  );
}
