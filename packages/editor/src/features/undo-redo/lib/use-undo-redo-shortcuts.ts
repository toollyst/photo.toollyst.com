import { useEffect } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { keyCommand, PHOTO_KEYS } from '../../../shared/keymap';
import { behindModal, undoesItself } from '../../../shared/lib/keyboard';
import { redoPiece, undoPiece } from '../../../shared/tools';

/**
 * Undo as the person means it: the last piece of what is still being done
 * (a stroke painted before Done), else the photo's last edit.
 */
export function undoHere(photoId: string) {
  if (!undoPiece(photoId)) usePhotoStore.getState().undo(photoId);
}

/** Redo, the same way. */
export function redoHere(photoId: string) {
  if (!redoPiece(photoId)) usePhotoStore.getState().redo(photoId);
}

/**
 * Undo and Redo on the active photo, by their keys in the keymap (⌘Z, and
 * ⇧⌘Z or Ctrl+Y, by default). Text fields keep their own undo, and a
 * modal dialog over the studio takes them from the photo behind it.
 */
export function useUndoRedoShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (undoesItself(event.target) || behindModal()) return;
      const id = keyCommand(event);
      const redo = id === PHOTO_KEYS.redo.id;
      if (id !== PHOTO_KEYS.undo.id && !redo) return;
      const { activeId } = usePhotoStore.getState();
      if (!activeId) return;
      event.preventDefault();
      if (redo) redoHere(activeId);
      else undoHere(activeId);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
