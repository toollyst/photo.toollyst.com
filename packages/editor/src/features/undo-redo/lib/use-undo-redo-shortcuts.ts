import { useEffect } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { isModKey, isTypingTarget } from '../../../shared/lib/keyboard';

/** ⌘Z undoes and ⇧⌘Z / Ctrl+Y redoes on the active photo. Text fields keep their own undo. */
export function useUndoRedoShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isModKey(event) || isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      const redo = (key === 'z' && event.shiftKey) || key === 'y';
      if (key !== 'z' && !redo) return;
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
