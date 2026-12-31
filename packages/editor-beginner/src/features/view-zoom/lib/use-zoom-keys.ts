'use client';

import {
  isTypingTarget,
  keyCommand,
  keyReleases,
  usePhotoStore,
  type ZoomTo,
  zoomStage,
} from '@photo/editor';
import { useEffect } from 'react';

import { useBeginner } from '../../../shared/model/stage/beginner';
import { VIEW_KEYS } from '../model/keys';

/** What each view command does to the view. */
const ZOOMS: ReadonlyMap<string, ZoomTo> = new Map([
  [VIEW_KEYS.zoomIn.id, 'in'],
  [VIEW_KEYS.zoomOut.id, 'out'],
  [VIEW_KEYS.fit.id, 'fit'],
]);

/** Space takes the hand where it would not press a button: on the stage or the page. */
const spaceIsFree = (target: EventTarget | null) =>
  target === document.body ||
  (target instanceof Element && !!target.closest('[data-stage]'));

/**
 * The view's keys while the photo is open, the keymap's (Photoshop's by
 * default): ⌘+ and ⌘− zoom a level in and out and ⌘0 fits, in place of the
 * browser's own zoom; holding Space gives the hand (H, the dock's, picks it
 * up). None while typing.
 */
export function useZoomKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const id = keyCommand(event);
      const to = id ? ZOOMS.get(id) : undefined;
      if (to !== undefined) {
        event.preventDefault();
        zoomStage(photoId, to);
        return;
      }
      if (id !== VIEW_KEYS.hand.id) return;
      const view = useBeginner.getState();
      if (!view.spaceHand && !spaceIsFree(event.target)) return;
      event.preventDefault();
      if (!view.spaceHand) view.setSpaceHand(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!keyReleases(event, VIEW_KEYS.hand.id)) return;
      if (!useBeginner.getState().spaceHand) return;
      event.preventDefault();
      useBeginner.getState().setSpaceHand(false);
    };
    const letGo = () => useBeginner.getState().setSpaceHand(false);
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
