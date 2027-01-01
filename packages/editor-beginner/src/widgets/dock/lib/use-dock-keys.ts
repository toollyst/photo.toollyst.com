import {
  isTypingTarget,
  type KeyCommand,
  keyCommand,
  msg,
  putDown,
  toolCommand,
  toolOf,
  toolOfCommand,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { pressTool, showPhotoValues } from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/stage/beginner';

/** Its own rows of the keymap, beside the tools'; Adjust waits for a key. */
export const DOCK_KEYS: KeyCommand[] = [
  { id: toolCommand('add'), what: msg('Add'), keys: ['='] },
  { id: toolCommand('adjust'), what: msg('Adjust'), keys: [] },
];

export function toggleAdd(photoId: string) {
  const { sheet, setSheet } = useBeginner.getState();
  // What is going on is finished first: something else comes next.
  putDown(photoId);
  setSheet(sheet === 'add' ? null : 'add');
}

/** What a key asks the dock for, if anything. */
function askedFor(event: KeyboardEvent): string | null {
  const command = keyCommand(event);
  const own = DOCK_KEYS.find((each) => each.id === command);
  if (own) return own.id === toolCommand('add') ? 'add' : 'adjust';
  return toolOfCommand(command)?.id ?? null;
}

/** The tools' keys, which stay when the photo is alone on the screen and the dock is not there. */
export function useDockKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const id = askedFor(event);
      if (!id) return;
      event.preventDefault();
      // A held H would pick the hand up and put it down again and again.
      if (toolOf(id)?.kind === 'held' && event.repeat) return;
      if (id === 'add') toggleAdd(photoId);
      else if (id === 'adjust') showPhotoValues(photoId);
      else pressTool(photoId, id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);
}
