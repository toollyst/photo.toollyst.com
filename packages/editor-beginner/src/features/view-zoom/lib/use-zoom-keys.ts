'use client';

import {
  isModKey,
  isTypingTarget,
  usePhotoStore,
  type ZoomTo,
  zoomStage,
} from '@photo/editor';
import { useEffect } from 'react';

import { useBeginner } from '../../../shared/model/beginner';

/** What ⌘ (Ctrl) with a key does to the view, as in Photoshop. */
function zoomKey(event: KeyboardEvent): ZoomTo | null {
  if (!isModKey(event) || event.altKey) return null;
  // ⌘+ arrives as ⌘= (or ⇧⌘=) on most layouts.
  if (event.key === '=' || event.key === '+') return 'in';
  if (event.key === '-' || event.key === '_') return 'out';
  if (!event.shiftKey && event.key === '0') return 'fit';
  return null;
}

/** Space takes the hand where it would not press a button: on the stage or the page. */
const spaceIsFree = (target: EventTarget | null) =>
  target === document.body ||
  (target instanceof Element && !!target.closest('[data-stage]'));

/**
 * The view's keys while the photo is open: ⌘+ and ⌘− zoom a level in and
 * out and ⌘0 fits, in place of the browser's own zoom; H picks the hand or
 * puts it down; holding Space gives the hand. None while typing.
 */
export function useZoomKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const to = zoomKey(event);
      if (to !== null) {
        event.preventDefault();
        zoomStage(photoId, to);
        return;
      }
      if (isModKey(event) || event.altKey) return;
      const view = useBeginner.getState();
      if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        if (!event.repeat) view.setHand(!view.hand);
        return;
      }
      if (event.key !== ' ') return;
      if (!view.spaceHand && !spaceIsFree(event.target)) return;
      event.preventDefault();
      if (!view.spaceHand) view.setSpaceHand(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !useBeginner.getState().spaceHand) return;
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
