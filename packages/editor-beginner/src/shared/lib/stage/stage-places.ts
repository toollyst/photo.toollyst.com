import { boxOn, flatKey } from '@photo/editor';
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
} from 'react';

/*
 * Places on the photo for a tool that takes one: where a pointer is, the
 * arrow keys moving there, and the keyboard's way to the photo and back.
 */

/** A place on the photo, 0–1. */
export type Place = { x: number; y: number };

/** A key moves the place this far (a share of the photo), with ⇧ ten times. */
const STEP = 0.002;
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export const inside = (value: number) => Math.min(1, Math.max(0, value));

/** The place under a point of the screen; null off the photo. */
export function placeOn(
  photo: Element | null,
  left: number,
  top: number,
): Place | null {
  const box = photo && boxOn(photo);
  if (!box?.width || !box.height) return null;
  const x = (left - box.left) / box.width;
  const y = (top - box.top) / box.height;
  return x < 0 || y < 0 || x > 1 || y > 1 ? null : { x, y };
}

/** Where an arrow key moves the place, from the photo's middle; null for another key. */
export function placeByKey(event: KeyboardEvent, at: Place | null) {
  const arrow = ARROWS[flatKey(event.key)];
  if (!arrow) return null;
  event.preventDefault();
  event.stopPropagation();
  const by = at ? STEP * (event.shiftKey ? 10 : 1) : 0;
  return {
    x: inside((at?.x ?? 0.5) + arrow[0] * by),
    y: inside((at?.y ?? 0.5) + arrow[1] * by),
  };
}

/**
 * The keyboard goes to the photo with the tool, and back to what it was on
 * after; not while something on the photo is typed in (`typed`).
 */
export function useStageFocus(
  stage: RefObject<HTMLElement | null>,
  typed?: () => boolean,
) {
  const isTyped = useEffectEvent(() => typed?.() ?? false);
  useEffect(() => {
    const before = document.activeElement;
    const own = stage.current;
    if (!isTyped()) own?.focus({ preventScroll: true });
    return () => {
      const lost =
        document.activeElement === own ||
        document.activeElement === document.body;
      if (lost && before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true });
      }
    };
  }, [stage]);
}
