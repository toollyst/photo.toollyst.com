import { BRUSH_KEYS, isTypingTarget, keyCommand } from '@photo/editor';
import { useEffect, useEffectEvent } from 'react';

import {
  brushFromSlider,
  brushToSlider,
  pxBrush,
  setPxBrush,
} from '../../model/tools/px-brush';

/*
 * What is changed of a brush without leaving the photo, the same for every
 * brush: ⇧[ and ⇧] its softness, the number keys its strength, and a drag
 * with ⌃⌥ (Windows: Alt and the right button) its size across and its
 * softness up and down.
 */

type Value = { get: () => number; set: (value: number) => void };

export type BrushHand = {
  /** Where its size is on its slider, 0–1. */
  size: Value;
  /** 0–100. */
  soft?: Value;
  /** 1–100. */
  strength?: Value;
};

/** A brush sized in the photo's pixels. */
export const pxSize = (tool: string, short: number): Value => ({
  get: () => brushToSlider(pxBrush(tool, short)),
  set: (at) => setPxBrush(tool, brushFromSlider(at)),
});

/** By how much a key's press softens. */
const SOFTER = 25;
/** So soon after the first (ms), a second digit makes a number with it: 4, 5 is 45. */
const TOGETHER = 600;
/** How far (CSS px) a drag goes from the least to the most there is. */
const FAR = { size: 700, soft: 300 };

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** Whether a press sizes the brush, in place of painting. */
const isSizing = (event: MouseEvent) =>
  event.altKey &&
  ((event.button === 0 && event.ctrlKey) ||
    (event.button === 2 && !event.ctrlKey && !event.metaKey));

const onPhoto = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('[data-photo-shown]');

export function useBrushHand(hand: BrushHand, on = true) {
  const now = useEffectEvent(() => hand);
  useEffect(() => {
    if (!on) return;
    let typed: { digit: number; at: number } | null = null;
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const { soft, strength } = now();
      const command = keyCommand(event);
      const way =
        command === BRUSH_KEYS.softer.id
          ? 1
          : command === BRUSH_KEYS.harder.id
            ? -1
            : 0;
      if (way) {
        if (!soft) return;
        event.preventDefault();
        soft.set(clamp(soft.get() + way * SOFTER, 0, 100));
        return;
      }
      const held = event.metaKey || event.ctrlKey || event.altKey;
      if (command || held || event.shiftKey || !strength) return;
      if (!/^\d$/.test(event.key)) return;
      event.preventDefault();
      const digit = Number(event.key);
      const before =
        typed && event.timeStamp - typed.at < TOGETHER ? typed.digit : null;
      typed = before === null ? { digit, at: event.timeStamp } : null;
      const said = before === null ? digit * 10 || 100 : before * 10 + digit;
      strength.set(clamp(said, 1, 100));
    };

    /** The right button opens no menu where it sized the brush. */
    let menu = false;
    const onMenu = (event: MouseEvent) => {
      if (!menu && !(event.altKey && onPhoto(event.target))) return;
      menu = false;
      event.preventDefault();
      event.stopPropagation();
    };
    let stop: (() => void) | null = null;
    const onPress = (event: PointerEvent) => {
      if (stop || !isSizing(event) || !onPhoto(event.target)) return;
      if (event.pointerType === 'touch') return;
      event.preventDefault();
      event.stopPropagation();
      menu = true;
      const { size, soft } = now();
      const from = { size: size.get(), soft: soft?.get() ?? 0 };
      const { pointerId, clientX, clientY } = event;
      const move = (to: PointerEvent) => {
        if (to.pointerId !== pointerId) return;
        // What paints as the mouse goes isn't told of it: its ring stays where it is.
        to.stopPropagation();
        size.set(clamp(from.size + (to.clientX - clientX) / FAR.size, 0, 1));
        soft?.set(
          Math.round(
            clamp(
              from.soft + ((clientY - to.clientY) / FAR.soft) * 100,
              0,
              100,
            ),
          ),
        );
      };
      const end = (up: PointerEvent) => {
        if (up.pointerId !== pointerId) return;
        up.stopPropagation();
        stop?.();
      };
      stop = () => {
        stop = null;
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', end, true);
        window.removeEventListener('pointercancel', end, true);
        // Windows asks for its menu as the button comes up.
        setTimeout(() => {
          menu = false;
        }, 50);
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('contextmenu', onMenu, true);
    return () => {
      stop?.();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('contextmenu', onMenu, true);
    };
  }, [on]);
}
