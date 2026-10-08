import {
  isModKey,
  isTypingTarget,
  usePhotoStore,
  type ZoomTo,
  zoomStage,
} from '@photo/editor';
import { useEffect } from 'react';

import { useCanvasTools } from '../model/tools';

/** What ⌘ with a key does to the zoom, as in Photoshop. */
function zoomKey(event: KeyboardEvent): ZoomTo | null {
  if (!isModKey(event) || event.altKey) return null;
  // ⌘+ arrives as ⌘= (or ⇧⌘=) on most layouts.
  if (event.key === '=' || event.key === '+') return 'in';
  if (event.key === '-' || event.key === '_') return 'out';
  // ⇧⌘1–9 show windows: only the bare keys zoom.
  if (event.shiftKey) return null;
  if (event.key === '0') return 'fit';
  if (event.key === '1') return 1;
  return null;
}

/** Space takes the hand where it would not press a button or type: on the canvas or the page. */
const spaceIsFree = (target: EventTarget | null) =>
  !isTypingTarget(target) &&
  (target === document.body ||
    (target instanceof Element && !!target.closest('[data-photo-canvas]')));

/**
 * The zoom keys on a photo's canvas: ⌘+ and ⌘− a level in and out, ⌘0 fits
 * the photo and ⌘1 shows it at 100%. Holding Space gives the hand.
 */
export function useZoomShortcuts(photoId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const to = zoomKey(event);
      if (to !== null) {
        event.preventDefault();
        zoomStage(photoId, to);
        return;
      }
      if (event.key !== ' ' || isModKey(event)) return;
      const { spaceHand, setSpaceHand } = useCanvasTools.getState();
      if (!spaceHand && !spaceIsFree(event.target)) return;
      event.preventDefault();
      if (!spaceHand) setSpaceHand(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ') return;
      const { spaceHand, setSpaceHand } = useCanvasTools.getState();
      if (!spaceHand) return;
      event.preventDefault();
      setSpaceHand(false);
    };
    const letGo = () => useCanvasTools.getState().setSpaceHand(false);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', letGo);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, [photoId, enabled]);
}
