import { isTypingTarget, keyCommand } from '@photo/editor';
import { type RefObject, useEffect } from 'react';

import {
  besideNext,
  moved,
  stepped,
  toggled,
} from '../../../shared/lib/look-set';
import { changeLook, toggleBeside, useLook } from '../../../shared/model/look';
import { markOf } from '../../../shared/model/marks';
import {
  leaveLook,
  markLooked,
  nextFace,
  nextFocus,
  toggleFocus,
} from '../model/act';
import { LOOK_KEYS } from '../model/keys';
import { toggleZoom, zoomBy } from '../model/screen';

/** What each command does; false when there is nothing for it to do. */
const RUN: Record<string, () => unknown> = {
  [LOOK_KEYS.close.id]: leaveLook,
  [LOOK_KEYS.zoom.id]: () => toggleZoom(),
  [LOOK_KEYS.closer.id]: () => zoomBy(true),
  [LOOK_KEYS.farther.id]: () => zoomBy(false),
  [LOOK_KEYS.beside.id]: () => changeLook(besideNext),
  [LOOK_KEYS.after.id]: () => changeLook((set) => stepped(set, 1)),
  [LOOK_KEYS.before.id]: () => changeLook((set) => stepped(set, -1)),
  [LOOK_KEYS.out.id]: () => changeLook((set) => toggled(set, set.at)),
  [LOOK_KEYS.face.id]: nextFace,
  [LOOK_KEYS.faces.id]: () => toggleBeside('faces'),
  [LOOK_KEYS.focus.id]: () => void nextFocus(),
  [LOOK_KEYS.marks.id]: toggleFocus,
  [LOOK_KEYS.info.id]: () => toggleBeside('info'),
};

/** An arrow: to the next photo, or along those side by side. */
function arrow(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
    return false;
  }
  const way =
    event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : null;
  if (!way) return false;
  changeLook((set) =>
    set.shown.length > 1 ? moved(set, way) : stepped(set, way),
  );
  return true;
}

/** The keys while photos are looked at (`LOOK_KEYS`), and the library's marks. */
export function useLookKeys(
  root: RefObject<HTMLElement | null>,
  onOpen: () => void,
) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (!useLook.getState().set) return;
      const target = event.target instanceof Element ? event.target : null;
      const over = target?.closest(
        '[role="dialog"]:not([data-slot="toast"]), [role="menu"], [role="alertdialog"]',
      );
      // A menu or a dialog over it has its own.
      if (over && over !== root.current) return;
      // A button gone to by Tab is pressed by these.
      const presses = event.key === ' ' || event.key === 'Enter';
      if (presses && target?.closest('button, a')) return;
      const id = keyCommand(event, 'look');
      const run =
        id === null ? undefined : id === LOOK_KEYS.open.id ? onOpen : RUN[id];
      if (run) {
        event.preventDefault();
        run();
        return;
      }
      if (arrow(event)) {
        event.preventDefault();
        return;
      }
      const mark = markOf(keyCommand(event, 'library'));
      if (!mark) return;
      event.preventDefault();
      markLooked(mark);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [root, onOpen]);
}
