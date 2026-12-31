'use client';

import {
  behindModal,
  isTypingTarget,
  keyCommand,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { splitHere } from '../model/clips';
import { MOTION_KEY, SPLIT_KEY } from '../model/keys';
import { toggleMotion, useMotion } from '../model/motion';

/** ⌥T: the timeline, open or away; ⌥S cuts its clips. */
export function useMotionKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || behindModal()) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      if (isTypingTarget(event.target)) return;
      const command = keyCommand(event);
      if (command === MOTION_KEY.id) toggleMotion();
      else if (command === SPLIT_KEY.id) {
        useMotion.setState({ on: true });
        splitHere(photoId);
      } else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);
}
