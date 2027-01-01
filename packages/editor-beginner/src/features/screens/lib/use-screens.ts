'use client';

import {
  behindModal,
  isTypingTarget,
  keyCommand,
  useEscape,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { SCREEN_KEYS } from '../model/keys';
import {
  leaveFull,
  lightsOn,
  toggleFull,
  toggleSecond,
  turnLights,
} from '../model/screens';

const DOES: Record<string, (() => void) | undefined> = {
  [SCREEN_KEYS.full.id]: toggleFull,
  [SCREEN_KEYS.lights.id]: turnLights,
  [SCREEN_KEYS.second.id]: toggleSecond,
};

/** The keys of how the window looks, and Escape back to how it was. */
export function useScreenKeys(photoId: string) {
  useEscape('view', () => lightsOn() || leaveFull());
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || behindModal()) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      if (isTypingTarget(event.target)) return;
      const does = DOES[keyCommand(event) ?? ''];
      if (!does) return;
      event.preventDefault();
      does();
    };
    // Left by the browser's own Escape, which it keeps to itself.
    const onScreen = () => {
      if (!document.fullscreenElement) leaveFull();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onScreen);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onScreen);
      leaveFull();
      lightsOn();
    };
  }, [photoId]);
}
