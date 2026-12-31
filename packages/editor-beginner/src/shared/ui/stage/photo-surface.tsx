'use client';

import { isTypingTarget, useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from 'react';

import {
  keysOf,
  pictureUnder,
  pixelAt,
  type XY,
} from '../../lib/stage/drag-on-stage';
import { useStageFocus } from '../../lib/stage/stage-places';
import { useKeyCross } from '../key-cross';
import { FingerLoupe } from './finger-loupe';

/** Where the mouse is over the photo, in its pixels, and how many of them a px of the screen is. */
export type Over = {
  at: XY;
  px: number;
  alt: boolean;
  shift: boolean;
  /** ⌘, or Ctrl. */
  mod: boolean;
  finger: boolean;
};

/** Where the mouse was last, with the keys held then. */
type Mouse = {
  clientX: number;
  clientY: number;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
};

/** The pixel of the photo a pointer is on. */
export function overOf(
  part: Element,
  frame: Size,
  event: Mouse & { pointerType?: string },
): Over {
  const box = pictureUnder(part).getBoundingClientRect();
  return {
    at: pixelAt(box, frame, { x: event.clientX, y: event.clientY }),
    px: frame.width / box.width,
    ...keysOf(event),
    mod: event.metaKey || event.ctrlKey,
    finger: event.pointerType === 'touch',
  };
}

const NOTHING = () => {};
const HELD = new Set(['Shift', 'Alt', 'Meta', 'Control']);

/**
 * What a tool that paints or draws is used on: the photo and all round it on the
 * stage. It has every press to itself, and says where the mouse is, when
 * the view moves under it too. With `onEnter`, the keyboard's cross is on
 * it: Enter puts it there, the arrows move it, Enter again is a press.
 * `words` say what the tool does there, when it doesn't paint.
 */
export function PhotoSurface({
  photoId,
  frame,
  view,
  cursor = 'none',
  onPress,
  onHover,
  onEnter,
  onKeyDown: onOwnKey,
  waits,
  words,
  tellsKeys = false,
  typed,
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
  /** The surface's keys, in place of the cross's. */
  onKeyDown?: (event: ReactKeyboardEvent<HTMLElement>) => void;
  /** Something waits that Enter finishes while there is no cross. */
  waits?: boolean;
  /** What the photo is called with this tool, and what the keyboard does on it. */
  words?: { label: string; about: string };
  /** ⇧, ⌥ and ⌘ pressed or let go of over the photo are told too, the mouse at rest. */
  tellsKeys?: boolean;
  /** Something on the photo is typed in now: a press leaves the keyboard there. */
  typed?: () => boolean;
  children?: ReactNode;
}) {
  const t = useT();
  const surface = useRef<HTMLButtonElement>(null);
  const mouse = useRef<Mouse | null>(null);
  useStageFocus(surface, typed);
  const { cross, drop, onKeyDown, mark } = useKeyCross({
    photoId,
    frame,
    onEnter: onEnter ?? NOTHING,
    waits,
  });
  const tell = useEffectEvent(() => {
    const { current } = mouse;
    if (cross) {
      const none = { alt: false, shift: false, mod: false, finger: false };
      return onHover({ at: cross, px: 1, ...none });
    }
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
    const { clientX, clientY, altKey, shiftKey, metaKey, ctrlKey } = event;
    mouse.current = { clientX, clientY, altKey, shiftKey, metaKey, ctrlKey };
    if (!event.buttons) tell();
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!mouse.current || !HELD.has(event.key)) return;
    if (event.type === 'keydown' && isTypingTarget(event.target)) return;
    const { altKey, shiftKey, metaKey, ctrlKey } = event;
    mouse.current = { ...mouse.current, altKey, shiftKey, metaKey, ctrlKey };
    tell();
  });
  useEffect(() => {
    if (!tellsKeys) return;
    const heard = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', heard);
    window.addEventListener('keyup', heard);
    return () => {
      window.removeEventListener('keydown', heard);
      window.removeEventListener('keyup', heard);
    };
  }, [tellsKeys]);
  return (
    <>
      <button
        ref={surface}
        type="button"
        data-area-stage
        data-retouch-stage
        data-key-cross={cross ? '' : undefined}
        aria-label={words?.label ?? t('Paint on the photo')}
        aria-description={
          words
            ? words.about
            : onEnter
              ? t(
                  'Enter puts a cross on the photo and paints with it. The arrow keys move it.',
                )
              : undefined
        }
        style={{ cursor }}
        className="absolute -inset-[100vmax] touch-none appearance-none bg-transparent outline-none select-none"
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          if (!typed?.()) event.currentTarget.focus({ preventScroll: true });
          drop();
          onPress(event);
        }}
        onMouseDown={(event) => {
          if (typed?.()) event.preventDefault();
        }}
        onPointerMove={at}
        onPointerUp={at}
        onPointerLeave={() => {
          mouse.current = null;
          tell();
        }}
        onKeyDown={onOwnKey ?? (onEnter && onKeyDown)}
      />
      {children}
      {mark}
      <FingerLoupe photoId={photoId} />
    </>
  );
}
