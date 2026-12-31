'use client';

import { useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import type { ReactNode, PointerEvent as ReactPointerEvent } from 'react';

import { useFinger } from '../../lib/use/use-finger';
import { ARROWS } from '../key-cross';

/** A point on the photo taken by a hand or the arrow keys (⇧ by ten), as large as either needs. */
export function Handle({
  place,
  frame,
  off,
  name,
  onPointerDown,
  onArrow,
  className,
  children,
  ...data
}: {
  /** In pixels of the picture. */
  place: readonly [number, number];
  frame: Size;
  /** Beside it, so far on the screen (CSS px). */
  off?: { x: number; y: number };
  name: string;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onArrow: (way: { x: number; y: number }, by: number) => void;
  className: string;
  children: ReactNode;
} & Record<`data-${string}`, unknown>) {
  const t = useT();
  const finger = useFinger();
  const side = finger ? 44 : 24;
  return (
    <button
      type="button"
      aria-label={name}
      aria-roledescription={t('movable corner')}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        const way = ARROWS[event.key];
        if (!way || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        event.stopPropagation();
        onArrow(way, event.shiftKey ? 10 : 1);
      }}
      style={{
        left: `${(place[0] / frame.width) * 100}%`,
        top: `${(place[1] / frame.height) * 100}%`,
        width: side,
        height: side,
        ...(off ? { transform: `translate(${off.x}px, ${off.y}px)` } : {}),
      }}
      className={`group pointer-events-auto absolute grid -translate-1/2 touch-none place-items-center outline-none ${className}`}
      {...data}
    >
      {children}
    </button>
  );
}
