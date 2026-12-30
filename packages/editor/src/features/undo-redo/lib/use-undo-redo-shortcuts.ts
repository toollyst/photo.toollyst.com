import { useEffect } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { keyCommand, PHOTO_KEYS } from '../../../shared/keymap';
import { behindModal, undoesItself } from '../../../shared/lib/keyboard';
import {
  backOf,
  givenBack,
  keepBack,
  redoPiece,
  returnPieces,
  takeBackUp,
  undoPiece,
  useTools,
} from '../../../shared/tools';

const lastKey = (photoId: string) =>
  usePhotoStore.getState().undoStack[photoId]?.at(-1)?.key;

/**
 * Undo as the person means it: the last piece of what is still being done
 * (a stroke painted before Done), else the photo's last edit. What was
 * just finished or dropped with a tool that keeps it (an outline's points)
 * comes back to the hand, with the edit it was finished into undone.
 */
export function undoHere(photoId: string) {
  if (undoPiece(photoId)) return;
  const back = backOf(photoId);
  const dropped = back?.key === null;
  const finished = !!back?.key && back.key === lastKey(photoId);
  if (!dropped) usePhotoStore.getState().undo(photoId);
  if (back && (dropped || finished)) takeBackUp(photoId, back);
}

/**
 * Redo, the same way. The edit what is in hand was finished into, made
 * again, takes it out of the hand; its undo gives it back again.
 */
export function redoHere(photoId: string) {
  if (redoPiece(photoId)) return;
  const given = givenBack(photoId);
  usePhotoStore.getState().redo(photoId);
  if (given?.key && given.key === lastKey(photoId)) {
    returnPieces(photoId, given);
  }
}

/** Whether Undo (Redo) has anything to do here. */
export function canStep(photoId: string, way: 'undo' | 'redo'): boolean {
  const { undoStack, redoStack } = usePhotoStore.getState();
  const hand = useTools.getState().hands[photoId];
  return way === 'undo'
    ? !!undoStack[photoId]?.length || !!hand?.pieces.length || !!backOf(photoId)
    : !!redoStack[photoId]?.length || !!hand?.undone.length;
}

// Another edit since: Undo is that edit's, and nothing is given back.
usePhotoStore.subscribe(({ undoStack }, before) => {
  if (undoStack === before.undoStack) return;
  for (const [photoId, { key }] of Object.entries(useTools.getState().backs)) {
    if (undoStack[photoId] === before.undoStack[photoId]) continue;
    if (undoStack[photoId]?.at(-1)?.key !== key) keepBack(photoId, null);
  }
});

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
