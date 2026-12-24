'use client';

import { heldFor } from '@photo/doc';
import {
  cn,
  isRawPhoto,
  pickWhiteBalance,
  putDown,
  type ToolStageProps,
  useOwnPicture,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import { showColumnForLayer } from '../../../shared/model/column';
import { triedHeld } from '../../../shared/model/held';
import { Loupe, type LoupeAt } from './loupe';

/** A key moves the place this far (a share of the photo), with ⇧ ten times. */
const STEP = 0.002;
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const inside = (value: number) => Math.min(1, Math.max(0, value));

/**
 * The white balance dropper over the photo: a loupe beside the pointer, over
 * a finger, and where that is let go the photo is made gray. The arrow keys
 * move it too, and Enter picks.
 */
export function DropperStage({ photoId }: ToolStageProps) {
  const t = useT();
  const stage = useRef<HTMLButtonElement>(null);
  const picture = useOwnPicture(photoId);
  const [at, setAt] = useState<LoupeAt | null>(null);
  const [busy, setBusy] = useState(false);
  /** The finger or button that is down. */
  const pressed = useRef<number | null>(null);

  // The keyboard goes to the photo, and back to what it was on after.
  useEffect(() => {
    const before = document.activeElement;
    const own = stage.current;
    own?.focus({ preventScroll: true });
    return () => {
      const lost =
        document.activeElement === own ||
        document.activeElement === document.body;
      if (lost && before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true });
      }
    };
  }, []);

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
    const box = stage.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return null;
    const x = (left - box.left) / box.width;
    const y = (top - box.top) / box.height;
    return x < 0 || y < 0 || x > 1 || y > 1
      ? null
      : { x, y, left, top, finger };
  };
  const placeAt = (event: PointerEvent) =>
    placeOf(event.clientX, event.clientY, event.pointerType !== 'mouse');

  const pick = async (place: { x: number; y: number }) => {
    if (busy) return;
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return;
    if (heldFor(photo, ['temperature', 'tint'], isRawPhoto(photoId)).length) {
      // The photo's values say why, and turn it back on.
      showColumnForLayer();
      triedHeld();
      putDown(photoId);
      return;
    }
    setBusy(true);
    try {
      const outcome = await pickWhiteBalance(photoId, {
        x: inside(place.x),
        y: inside(place.y),
      });
      // Refused, it stays in hand for another place.
      if (outcome.done || outcome.problem.problem === 'nothing') {
        putDown(photoId);
      }
    } finally {
      setBusy(false);
      setAt(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (arrow) {
      event.preventDefault();
      event.stopPropagation();
      const box = stage.current?.getBoundingClientRect();
      if (!box) return;
      const by = STEP * (event.shiftKey ? 10 : 1);
      const x = inside((at?.x ?? 0.5) + (at ? arrow[0] * by : 0));
      const y = inside((at?.y ?? 0.5) + (at ? arrow[1] * by : 0));
      setAt({
        x,
        y,
        left: box.left + x * box.width,
        top: box.top + y * box.height,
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
        aria-label={t('Pick what should be gray')}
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
