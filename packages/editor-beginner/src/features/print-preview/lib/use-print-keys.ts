'use client';

import {
  behindModal,
  isTypingTarget,
  keyCommand,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';
import { togglePrint } from '../../../shared/model/stage/print';
import { PRINT_KEY } from '../model/keys';

/** ⇧Y: the photo as it prints, and as it is again. */
export function usePrintKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || behindModal()) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      if (isTypingTarget(event.target)) return;
      if (keyCommand(event) !== PRINT_KEY.id) return;
      event.preventDefault();
      togglePrint();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);
}
