'use client';

import { cn } from '../../../shared/lib/utils';
import type { Pixels } from '../lib/place-geometry';
import { GRIP } from './light-line';

/** A value a grip on the stage holds, as it is read and moved by the keys. */
export type GripValue = {
  /** What it is, said already. */
  label: string;
  now: number;
  min: number;
  max: number;
  /** As it is read: "15%". */
  text: string;
};

const WAYS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};

/**
 * A grip on the stage that holds one value: dragged on the photo, or moved
 * by the arrow keys, 1 of its unit, with ⇧ 10. `at` in CSS pixels of the
 * picture's box.
 */
export function Grip({
  at,
  value,
  onPress,
  onClick,
  onStep,
  className,
  children,
}: {
  at: Pixels;
  value: GripValue;
  onPress: (event: React.PointerEvent<HTMLElement>) => void;
  /** It was pressed and let go of, dragged or not. */
  onClick?: () => void;
  /** The keys moved it by so many of its unit. */
  onStep: (by: number) => void;
  className?: string;
  /** What it looks like; a small round grip when left out. */
  children?: React.ReactNode;
}) {
  return (
    <span
      role="slider"
      tabIndex={0}
      data-grip
      aria-label={value.label}
      aria-valuenow={value.now}
      aria-valuemin={value.min}
      aria-valuemax={value.max}
      aria-valuetext={value.text}
      title={`${value.label} · ${value.text}`}
      onPointerDown={onPress}
      onClick={onClick}
      onKeyDown={(event) => {
        const way = WAYS[event.key];
        if (!way || event.metaKey || event.ctrlKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        onStep(way * (event.shiftKey ? 10 : 1));
      }}
      className={cn(
        'group pointer-events-auto absolute grid size-7 -translate-1/2 cursor-grab touch-none place-items-center rounded-full outline-none active:cursor-grabbing pointer-coarse:size-11',
        className,
      )}
      style={{ left: at.x, top: at.y }}
    >
      {children ?? (
        <span className={cn(GRIP, 'size-3 bg-white pointer-coarse:size-4')} />
      )}
    </span>
  );
}
