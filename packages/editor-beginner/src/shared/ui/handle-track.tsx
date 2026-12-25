'use client';

import { cn, follow } from '@photo/editor';
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from 'react';

/** One handle on a track. */
export type Handle = {
  key: string;
  /** Its name, translated. */
  label: string;
  /** Where it stands, 0–1 along the track. */
  at: number;
  value: number;
  /** How far its value goes now. */
  ends: readonly [least: number, most: number];
  /** What fills it, as a class: the tone it stands for. */
  fill: string;
  /** Taken before the others where they stand in one place. */
  first?: boolean;
  /** Dragged to there (0–1, past the ends too). */
  onDrag: (at: number) => void;
  /** A key: that many of its steps up, or (`across`) to the right. */
  onStep: (steps: number, across: boolean) => void;
  /** Pressed: what it returns is called when it is let go, or (`done` false) called off. */
  onPress?: (event: PointerEvent) => (done: boolean) => void;
};

/** Handles this near one another, in px, are in one place. */
const TOGETHER = 6;

const UP: Record<string, number> = {
  ArrowUp: 1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
  Home: Number.NEGATIVE_INFINITY,
  End: Number.POSITIVE_INFINITY,
};
const ACROSS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

/**
 * Handles under what they set (a histogram, a curve, a band of tones),
 * each a slider: the nearest to a press is dragged, by as much as the
 * pointer moves, so a press alone changes nothing. One drag is one undo,
 * and Escape in the middle of it puts it back. The arrow keys move the
 * focused one by a step, with ⇧ by ten.
 */
export function HandleTrack({
  handles,
  className,
  children,
}: {
  handles: readonly Handle[];
  className?: string;
  /** What the track itself shows. */
  children?: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  // The handles as they are at each move of a drag, not as it began.
  const latest = useRef(handles);
  useLayoutEffect(() => {
    latest.current = handles;
  });

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const box = track.current?.getBoundingClientRect();
    if (event.button !== 0 || !box?.width) return;
    const pressed = event.clientX - box.left;
    const away = (handle: Handle) => Math.abs(handle.at * box.width - pressed);
    const taken = handles.reduce((best, handle) => {
      const [a, b] = [away(best), away(handle)];
      return Math.abs(a - b) < TOGETHER && !!best.first !== !!handle.first
        ? best.first
          ? best
          : handle
        : b < a
          ? handle
          : best;
    });
    event.preventDefault();
    track.current
      ?.querySelector<HTMLElement>(`[data-handle="${taken.key}"]`)
      ?.focus({ preventScroll: true });
    const released = taken.onPress?.(event);
    const from = taken.at * box.width - pressed;
    follow(event, {
      live: true,
      of: [],
      slop: 2,
      move: (moved) =>
        latest.current
          .find(({ key }) => key === taken.key)
          ?.onDrag((moved.clientX - box.left + from) / box.width),
      end: released,
    });
  };

  const onKeyDown = (handle: Handle) => (event: KeyboardEvent) => {
    const across = ACROSS[event.key];
    const by = across ?? UP[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    handle.onStep(by * (event.shiftKey ? 10 : 1), !!across);
  };

  return (
    <div
      ref={track}
      onPointerDown={onPointerDown}
      className={cn(
        'relative h-4 cursor-ew-resize touch-pan-y select-none pointer-coarse:h-11',
        className,
      )}
    >
      {children}
      {handles.map((handle) => (
        <span
          key={handle.key}
          role="slider"
          tabIndex={0}
          data-handle={handle.key}
          aria-label={handle.label}
          aria-orientation="horizontal"
          aria-valuemin={handle.ends[0]}
          aria-valuemax={handle.ends[1]}
          aria-valuenow={handle.value}
          onKeyDown={onKeyDown(handle)}
          style={{ left: `${Math.min(1, Math.max(0, handle.at)) * 100}%` }}
          className={cn(
            'absolute top-0 -translate-x-1/2 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:top-1',
            handle.first && 'z-10',
          )}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 12 14"
            className={cn(
              'block h-3.5 w-3 stroke-foreground pointer-coarse:h-6 pointer-coarse:w-5',
              handle.fill,
            )}
          >
            <path
              d="M6 1 11 6V13H1V6Z"
              strokeWidth={1}
              strokeLinejoin="round"
            />
          </svg>
        </span>
      ))}
    </div>
  );
}

/** The numbers of handles, side by side under them, and in the room beside them what puts them back (`reset`). */
export function HandleNumbers({
  reset,
  children,
}: {
  reset?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative grid">
      <div className="flex gap-1.5 *:min-w-0 *:flex-1">{children}</div>
      {reset}
    </div>
  );
}
