'use client';

import { boxOn, cn, flatAt } from '@photo/editor';
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  type Place,
  placeByKey,
  placeOn,
  useStageFocus,
} from '../../lib/stage/stage-places';
import { Loupe, type LoupeAt } from '../stage/loupe';

/**
 * A dropper over the photo, whatever it is for: a loupe on `picture` beside
 * the pointer, over a finger, and where that is let go is picked. The arrow
 * keys move it too, and Enter picks.
 */
export function Dropper({
  picture,
  label,
  busy,
  onPick,
}: {
  /** What the loupe shows: the picture the color is read from. */
  picture: ImageBitmap | null;
  /** What it is for, translated. */
  label: string;
  /** What was picked is still being worked out. */
  busy: boolean;
  /** Resolves once it is done with, and the loupe goes. */
  onPick: (place: Place) => Promise<void>;
}) {
  const stage = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<LoupeAt | null>(null);
  /** The finger or button that is down. */
  const pressed = useRef<number | null>(null);

  useStageFocus(stage);

  // A second finger zooms: what the first was on is not picked.
  useEffect(() => {
    const second = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      if (pressed.current === null || pressed.current === event.pointerId) {
        return;
      }
      pressed.current = null;
      setAt(null);
    };
    window.addEventListener('pointerdown', second, true);
    return () => window.removeEventListener('pointerdown', second, true);
  }, []);

  /** The place under a point of the screen; null off the photo. */
  const placeOf = (
    left: number,
    top: number,
    finger = false,
  ): LoupeAt | null => {
    const place = placeOn(stage.current, left, top);
    return place && { ...place, left, top, finger };
  };
  const placeAt = (event: PointerEvent) =>
    placeOf(flatAt(event).x, flatAt(event).y, event.pointerType !== 'mouse');

  const pick = async (place: Place) => {
    if (busy) return;
    try {
      await onPick(place);
    } finally {
      setAt(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const place = placeByKey(event, at);
    const box = stage.current && boxOn(stage.current);
    if (place) {
      if (!box) return;
      setAt({
        ...place,
        left: box.left + place.x * box.width,
        top: box.top + place.y * box.height,
        finger: false,
      });
    } else if ((event.key === 'Enter' || event.key === ' ') && at) {
      event.preventDefault();
      event.stopPropagation();
      void pick(at);
    }
  };

  return (
    <>
      <button
        ref={stage}
        type="button"
        data-dropper
        aria-label={label}
        aria-busy={busy}
        className={cn(
          'absolute inset-0 h-full w-full touch-none appearance-none bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring',
          busy ? 'cursor-progress' : 'cursor-crosshair',
        )}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          pressed.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          setAt(placeAt(event));
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse' && pressed.current === null) return;
          setAt(placeAt(event));
        }}
        onPointerUp={(event) => {
          if (pressed.current !== event.pointerId) return;
          pressed.current = null;
          const place = placeAt(event);
          if (event.pointerType !== 'mouse') setAt(null);
          if (place) void pick(place);
        }}
        onPointerCancel={() => {
          pressed.current = null;
          setAt(null);
        }}
        onPointerLeave={() => {
          if (pressed.current === null) setAt(null);
        }}
        onKeyDown={onKeyDown}
      />
      {at && picture ? <Loupe picture={picture} at={at} /> : null}
    </>
  );
}
