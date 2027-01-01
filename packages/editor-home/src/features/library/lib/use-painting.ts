import type { PointerEvent, SyntheticEvent } from 'react';

import { endStroke, paintOver, usePainter } from '../model/painter';

const photoAt = (x: number, y: number) =>
  document
    .elementFromPoint(x, y)
    ?.closest('[data-photo]')
    ?.getAttribute('data-photo');

const isOn = () => usePainter.getState().on;

/** While the painter is on, a press and a drag over photos paint them: nothing opens or is picked. A finger drags to scroll, and paints by a tap. */
export const painting = {
  onPointerDownCapture: (event: PointerEvent) => {
    if (!isOn() || event.button !== 0) return;
    event.stopPropagation();
    if (event.pointerType === 'touch') return;
    event.preventDefault();
    const off = event.altKey;
    const over = (x: number, y: number) => {
      const id = photoAt(x, y);
      if (id) paintOver(id, off);
    };
    over(event.clientX, event.clientY);
    const move = (moved: globalThis.PointerEvent) => {
      // Every photo it went over, however fast.
      for (const each of moved.getCoalescedEvents()) {
        over(each.clientX, each.clientY);
      }
      over(moved.clientX, moved.clientY);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      void endStroke();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  },
  onClickCapture: (event: SyntheticEvent) => {
    if (!isOn()) return;
    event.stopPropagation();
    event.preventDefault();
    const press = event.nativeEvent as globalThis.PointerEvent;
    // A tap, or a key pressed on a photo.
    if (press.pointerType !== 'touch' && press.detail !== 0) return;
    const id =
      event.target instanceof Element
        ? event.target.closest('[data-photo]')?.getAttribute('data-photo')
        : null;
    if (!id) return;
    paintOver(id, press.altKey);
    void endStroke();
  },
  onDragStartCapture: (event: SyntheticEvent) => {
    if (isOn()) event.preventDefault();
  },
};
