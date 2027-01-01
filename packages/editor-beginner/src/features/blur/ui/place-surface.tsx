'use client';

import { boxOn, cn, flatAt, useT } from '@photo/editor';
import { type PointerEvent, type ReactNode, useRef, useState } from 'react';

import {
  type Place,
  placeByKey,
  useStageFocus,
} from '../../../shared/lib/stage/stage-places';

/**
 * The photo under a tool that takes places on it: a press anywhere, or by
 * the keys a cross the arrows move and Enter presses. What is drawn over it
 * (handles) has its own presses.
 */
export function PlaceSurface({
  label,
  busy = false,
  onPress,
  onEnter,
  children,
}: {
  /** What a press does, said already; the keys are said after it. */
  label: string;
  busy?: boolean;
  onPress: (event: PointerEvent<HTMLButtonElement>, at: Place) => void;
  onEnter: (at: Place, shift: boolean) => void;
  children?: ReactNode;
}) {
  const t = useT();
  const surface = useRef<HTMLButtonElement>(null);
  const [cross, setCross] = useState<Place | null>(null);
  useStageFocus(surface);
  return (
    <>
      <button
        ref={surface}
        type="button"
        data-place-surface
        aria-busy={busy}
        aria-label={`${label} ${t('Arrow keys move the cross, Enter presses there.')}`}
        className={cn(
          'absolute inset-0 cursor-crosshair touch-none outline-none select-none',
          busy && 'cursor-progress',
        )}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.preventDefault();
          event.stopPropagation();
          surface.current?.focus({ preventScroll: true });
          setCross(null);
          const box = boxOn(event.currentTarget);
          onPress(event, {
            x: (flatAt(event).x - box.left) / box.width,
            y: (flatAt(event).y - box.top) / box.height,
          });
        }}
        onBlur={() => setCross(null)}
        onKeyDown={(event) => {
          const to = placeByKey(event, cross);
          if (to) {
            setCross(to);
            return;
          }
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          if (cross) onEnter(cross, event.shiftKey);
          else setCross({ x: 0.5, y: 0.5 });
        }}
      />
      {cross ? (
        <span
          aria-hidden="true"
          data-place-cross
          className="pointer-events-none absolute size-6 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgb(0_0_0/0.55),inset_0_0_0_1.5px_rgb(0_0_0/0.55)]"
          style={{ left: `${cross.x * 100}%`, top: `${cross.y * 100}%` }}
        >
          <span className="absolute top-1/2 left-1/2 size-1 -translate-1/2 rounded-full bg-white ring-1 ring-black/60" />
        </span>
      ) : null}
      {children}
    </>
  );
}
