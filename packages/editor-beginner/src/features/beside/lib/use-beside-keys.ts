'use client';

import {
  behindModal,
  isTypingTarget,
  keyCommand,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { toggleBeside } from '../model/beside';
import { BESIDE_KEY } from '../model/keys';

/** ⇧N: another photo beside this one, and this one alone again. */
export function useBesideKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || behindModal()) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      if (isTypingTarget(event.target)) return;
      if (keyCommand(event) !== BESIDE_KEY.id) return;
      event.preventDefault();
      toggleBeside(photoId);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);
}
