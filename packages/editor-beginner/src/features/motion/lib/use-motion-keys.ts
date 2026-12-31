'use client';

import {
  behindModal,
  isTypingTarget,
  keyCommand,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { MOTION_KEY } from '../model/keys';
import { toggleMotion } from '../model/motion';

/** ⌥T: the timeline, open or away. */
export function useMotionKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || behindModal()) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      if (isTypingTarget(event.target)) return;
      if (keyCommand(event) !== MOTION_KEY.id) return;
      event.preventDefault();
      toggleMotion();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);
}
