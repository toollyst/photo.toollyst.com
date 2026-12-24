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

import {
  inside,
  placeByKey,
  placeOn,
  useStageFocus,
} from '../../../shared/lib/stage-places';
import { showColumnForLayer } from '../../../shared/model/column';
import { triedHeld } from '../../../shared/model/held';
import { Loupe, type LoupeAt } from './loupe';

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
    const place = placeByKey(event, at);
    const box = stage.current?.getBoundingClientRect();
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
