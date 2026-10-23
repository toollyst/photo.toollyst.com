import { useEffect } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { keyCommand, PHOTO_KEYS } from '../../../shared/keymap';
import { behindModal, isTypingTarget } from '../../../shared/lib/keyboard';

/**
 * Undo and Redo on the active photo, by their keys in the keymap (⌘Z, and
 * ⇧⌘Z or Ctrl+Y, by default). Text fields keep their own undo, and a
 * modal dialog over the studio takes them from the photo behind it.
 */
export function useUndoRedoShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || behindModal()) return;
      const id = keyCommand(event);
      const redo = id === PHOTO_KEYS.redo.id;
      if (id !== PHOTO_KEYS.undo.id && !redo) return;
      const { activeId, undo, redo: redoStep } = usePhotoStore.getState();
      if (!activeId) return;
      event.preventDefault();
      if (redo) redoStep(activeId);
      else undo(activeId);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
