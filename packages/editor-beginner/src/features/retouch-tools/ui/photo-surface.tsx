'use client';

import { useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from 'react';

import {
  keysOf,
  pictureUnder,
  pixelAt,
  type XY,
} from '../../../shared/lib/drag-on-stage';
import { useStageFocus } from '../../../shared/lib/stage-places';
import { FingerLoupe } from '../../../shared/ui/finger-loupe';
import { useKeyCross } from '../../../shared/ui/key-cross';

/** Where the mouse is over the photo, in its pixels, and how many of them a px of the screen is. */
export type Over = { at: XY; px: number; alt: boolean; finger: boolean };

/** The pixel of the photo a pointer is on. */
export function overOf(
  part: Element,
  frame: Size,
  event: {
    clientX: number;
    clientY: number;
    altKey: boolean;
    shiftKey: boolean;
    pointerType?: string;
  },
): Over {
  const box = pictureUnder(part).getBoundingClientRect();
  return {
    at: pixelAt(box, frame, { x: event.clientX, y: event.clientY }),
    px: frame.width / box.width,
    alt: keysOf(event).alt,
    finger: event.pointerType === 'touch',
  };
}

const NOTHING = () => {};

/**
 * What a retouching tool is used on: the photo and all round it on the
 * stage. It has every press to itself, and says where the mouse is, when
 * the view moves under it too. With `onEnter`, the keyboard's cross is on
 * it: Enter puts it there, the arrows move it, Enter again is a press.
 */
export function PhotoSurface({
  photoId,
  frame,
  view,
  cursor = 'none',
  onPress,
  onHover,
  onEnter,
  children,
}: {
  photoId: string;
  frame: Size;
  /** Another each time the photo is elsewhere on the screen. */
  view: unknown;
  cursor?: string;
  onPress: (event: ReactPointerEvent<HTMLElement>) => void;
  onHover: (over: Over | null) => void;
  /** Enter with the cross there, in the photo's pixels. */
  onEnter?: (at: XY) => void;
  children?: ReactNode;
}) {
  const t = useT();
  const surface = useRef<HTMLButtonElement>(null);
  const mouse = useRef<{
    clientX: number;
    clientY: number;
    altKey: boolean;
    shiftKey: boolean;
  } | null>(null);
  useStageFocus(surface);
  const { cross, drop, onKeyDown, mark } = useKeyCross({
    photoId,
    frame,
    onEnter: onEnter ?? NOTHING,
  });
  const tell = useEffectEvent(() => {
    const { current } = mouse;
    if (cross) return onHover({ at: cross, px: 1, alt: false, finger: false });
    onHover(
      current && surface.current
        ? overOf(surface.current, frame, current)
        : null,
    );
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: the same place on the screen is another on the photo
  useLayoutEffect(() => tell(), [view, frame, cross]);
  const at = (event: ReactPointerEvent) => {
    if (event.pointerType === 'touch') return;
    const { clientX, clientY, altKey, shiftKey } = event;
    mouse.current = { clientX, clientY, altKey, shiftKey };
    if (!event.buttons) tell();
  };
  return (
    <>
      <button
        ref={surface}
        type="button"
        data-area-stage
        data-retouch-stage
        data-key-cross={cross ? '' : undefined}
        aria-label={t('Paint on the photo')}
        aria-description={
          onEnter
            ? t(
                'Enter puts a cross on the photo and paints with it. The arrow keys move it.',
              )
            : undefined
        }
        style={{ cursor }}
        className="absolute -inset-[100vmax] touch-none appearance-none bg-transparent outline-none select-none"
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.focus({ preventScroll: true });
          drop();
          onPress(event);
        }}
        onPointerMove={at}
        onPointerUp={at}
        onPointerLeave={() => {
          mouse.current = null;
          tell();
        }}
        onKeyDown={onEnter && onKeyDown}
      />
      {children}
      {mark}
      <FingerLoupe photoId={photoId} />
    </>
  );
}
