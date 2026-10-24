import { useEffect } from 'react';

import { type KeyPress, keyCommand, PHOTO_KEYS } from '../../../shared/keymap';
import { behindModal, isTypingTarget } from '../../../shared/lib/keyboard';

/**
 * Back or Forward when a key asks for it; null in a text field (⌘← goes to
 * the line's start there) or under a modal dialog. The keys are the
 * keymap's, and only where the app's menu has the commands (the desktop app).
 */
export function historyStep(
  press: KeyPress,
  at: { typing: boolean; modal: boolean },
): 'back' | 'forward' | null {
  if (at.typing || at.modal) return null;
  const id = keyCommand(press);
  if (id === PHOTO_KEYS.back.id) return 'back';
  if (id === PHOTO_KEYS.forward.id) return 'forward';
  return null;
}

/**
 * Back and Forward by their keys: the window takes them, not the menu, so a
 * text field keeps its own (RT-110).
 */
export function useHistoryKeys() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const step = historyStep(event, {
        typing: isTypingTarget(event.target),
        modal: behindModal(),
      });
      if (!step) return;
      event.preventDefault();
      if (step === 'back') window.history.back();
      else window.history.forward();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
