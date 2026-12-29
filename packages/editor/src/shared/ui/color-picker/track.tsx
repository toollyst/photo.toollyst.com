'use client';

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useRef,
} from 'react';

import { cn } from '../../lib/utils';

export type Spot = { x: number; y: number };

const within = (value: number) => Math.min(1, Math.max(0, value));
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/**
 * A field of colors with a spot dragged on it: across alone (a strip), or
 * across and up (`flat`). The arrows move it by a hundredth, with ⇧ by ten.
 * `spot` is 0–1 across and from the bottom up.
 */
export function Track({
  label,
  said,
  spot,
  flat = false,
  color,
  className,
  style,
  onChange,
}: {
  label: string;
  /** Where it is, in words. */
  said: string;
  spot: Spot;
  flat?: boolean;
  /** What is under the spot. */
  color: string;
  className?: string;
  /** Its colors: data, not a style of the app. */
  style: CSSProperties;
  onChange: (spot: Spot) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const to = (event: PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return;
    onChange({
      x: within((event.clientX - box.left) / box.width),
      y: flat ? within(1 - (event.clientY - box.top) / box.height) : spot.y,
    });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const way = ARROWS[event.key];
    if (!way || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    const by = event.shiftKey ? 0.1 : 0.01;
    onChange(
      flat
        ? { x: within(spot.x + way[0] * by), y: within(spot.y + way[1] * by) }
        : { x: within(spot.x + (way[0] || way[1]) * by), y: spot.y },
    );
  };
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(spot.x * 100)}
      aria-valuetext={said}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        to(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) to(event);
      }}
      style={style}
      className={cn(
        'relative touch-none rounded-xl ring-1 ring-foreground/10 outline-none ring-inset focus-visible:ring-3 focus-visible:ring-ring/50',
        flat ? 'cursor-crosshair' : 'cursor-ew-resize',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute size-4 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white shadow-sm ring-1 ring-black/40"
        style={{
          left: `${spot.x * 100}%`,
          bottom: `${(flat ? spot.y : 0.5) * 100}%`,
          background: color,
        }}
      />
    </div>
  );
}
