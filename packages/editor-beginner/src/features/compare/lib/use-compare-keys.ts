'use client';

import {
  behindModal,
  type Hold,
  holdNear,
  isTypingTarget,
  keyCommand,
  keyReleases,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { toggleCompare } from '../../../shared/model/stage/compare';
import { holdLook } from '../../../shared/model/stage/looks';
import { COMPARE_KEYS } from '../model/keys';

/**
 * The keys held to compare, at once and only while they are down: the photo
 * as it was before (`\`), and the photo without the value the focus is on
 * (⌥`\`, in its number too, where it types nothing). Y puts the two side by
 * side until it is pressed again.
 */
export function useCompareKeys(photoId: string) {
  useEffect(() => {
    let on: { id: string; hold: Hold } | null = null;
    const letGo = () => {
      on?.hold.end();
      on = null;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || behindModal()) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const id = keyCommand(event);
      if (id === COMPARE_KEYS.beside.id && !isTypingTarget(event.target)) {
        event.preventDefault();
        if (!event.repeat) toggleCompare(photoId, 'beside');
        return;
      }
      const before = id === COMPARE_KEYS.before.id;
      if (!before && id !== COMPARE_KEYS.without.id) return;
      if (before && isTypingTarget(event.target)) return;
      event.preventDefault();
      if (event.repeat || on) return;
      const hold = before
        ? holdLook(photoId, null, '')
        : holdNear(document.activeElement);
      if (!hold) return;
      on = { id, hold };
      hold.ready();
      hold.show();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (on && keyReleases(event, on.id)) letGo();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', letGo);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, [photoId]);
}
