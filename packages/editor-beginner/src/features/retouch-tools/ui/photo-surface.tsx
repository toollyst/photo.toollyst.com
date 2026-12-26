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

/**
 * What a retouching tool is used on: the photo and all round it on the
 * stage. It has every press to itself, and says where the mouse is, when
 * the view moves under it too.
 */
export function PhotoSurface({
  photoId,
  frame,
  view,
  cursor = 'none',
  onPress,
  onHover,
  children,
}: {
  photoId: string;
  frame: Size;
  /** Another each time the photo is elsewhere on the screen. */
  view: unknown;
  cursor?: string;
  onPress: (event: ReactPointerEvent<HTMLElement>) => void;
  onHover: (over: Over | null) => void;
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
  const tell = useEffectEvent(() => {
    const { current } = mouse;
    onHover(
      current && surface.current
        ? overOf(surface.current, frame, current)
        : null,
    );
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: the same place on the screen is another on the photo
  useLayoutEffect(() => tell(), [view, frame]);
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
        aria-label={t('Paint on the photo')}
        style={{ cursor }}
        className="absolute -inset-[100vmax] touch-none appearance-none bg-transparent outline-none select-none"
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.focus({ preventScroll: true });
          onPress(event);
        }}
        onPointerMove={at}
        onPointerUp={at}
        onPointerLeave={() => {
          mouse.current = null;
          tell();
        }}
      />
      {children}
      <FingerLoupe photoId={photoId} />
    </>
  );
}
