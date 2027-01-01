import { useEffect, useEffectEvent } from 'react';

import { isTypingTarget } from '../../lib/keyboard';

/**
 * What Escape leaves, the nearest first, one a press: what lies over the
 * editor (the AI's scene), a drag, a form open in place of the values, what
 * waits to be finished, the tool in hand, how the whole window looks (the
 * photo alone on it), what is selected.
 */
const ORDER = [
  'scene',
  'drag',
  'form',
  'work',
  'tool',
  'view',
  'selection',
] as const;
export type EscapeOf = (typeof ORDER)[number];

/** Leaves it; false when there was nothing to leave. */
type Leave = () => boolean;

const waiting = new Map<EscapeOf, Set<Leave>>();

/**
 * A list, a menu, a sheet or a dialog is open: it closes itself first. A
 * toast is none of them, though it has the role: it says something and
 * goes, and what is in the hand is left with it there.
 */
export const popupOpen = (page: ParentNode = document): boolean =>
  !!page.querySelector(
    '[role="menu"]:not([data-closed]), [role="listbox"]:not([data-closed]), [role="dialog"]:not([data-closed], [data-slot="toast"]), [role="alertdialog"]:not([data-closed], [data-slot="toast"])',
  );

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) {
    return;
  }
  if (popupOpen()) {
    // A drag in the dialog itself is nearer than the dialog.
    for (const leave of waiting.get('drag') ?? []) {
      if (!leave()) continue;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    return;
  }
  const typing = isTypingTarget(event.target);
  for (const of of ORDER) {
    // In a text field the key is the field's; what covers the editor still goes.
    if (typing && of !== 'scene') return;
    for (const leave of waiting.get(of) ?? []) {
      if (!leave()) continue;
      event.preventDefault();
      return;
    }
  }
}

/** Escape leaves this when nothing nearer does. Returns the stop. */
export function onEscape(of: EscapeOf, leave: Leave): () => void {
  if (![...waiting.values()].some((each) => each.size)) {
    // On the way in: a popover with the focus in it keeps the key to itself.
    document.addEventListener('keydown', onKeyDown, true);
  }
  const mine = waiting.get(of) ?? new Set();
  waiting.set(of, mine.add(leave));
  return () => {
    mine.delete(leave);
    if (![...waiting.values()].some((each) => each.size)) {
      document.removeEventListener('keydown', onKeyDown, true);
    }
  };
}

/** `onEscape` for as long as a part of the screen is there. */
export function useEscape(of: EscapeOf, leave: Leave) {
  const now = useEffectEvent(leave);
  useEffect(() => onEscape(of, () => now()), [of]);
}
