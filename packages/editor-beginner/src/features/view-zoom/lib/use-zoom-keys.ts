'use client';

import {
  flipStage,
  isTypingTarget,
  keyCommand,
  keyReleases,
  uprightStage,
  usePhotoStore,
  useTools,
  type ZoomTo,
  zoomStage,
} from '@photo/editor';
import { useEffect } from 'react';

import {
  giveHandBack,
  holdHand,
  letHandGo,
} from '../../../shared/lib/stage/lent-hand';
import { VIEW_KEYS } from '../model/keys';

/** What each view command does to the view. */
const ZOOMS: ReadonlyMap<string, ZoomTo> = new Map<string, ZoomTo>([
  [VIEW_KEYS.zoomIn.id, 'in'],
  [VIEW_KEYS.zoomOut.id, 'out'],
  [VIEW_KEYS.fit.id, 'fit'],
  [VIEW_KEYS.whole.id, 1],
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
      if (id === VIEW_KEYS.mirror.id || id === VIEW_KEYS.upright.id) {
        event.preventDefault();
        if (id === VIEW_KEYS.mirror.id) flipStage(photoId);
        else uprightStage(photoId);
        return;
      }
      if (id !== VIEW_KEYS.hand.id) return;
      const { lent } = useTools.getState();
      if (!lent && !spaceIsFree(event.target)) return;
      event.preventDefault();
      holdHand();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!keyReleases(event, VIEW_KEYS.hand.id)) return;
      if (!useTools.getState().lent) return;
      event.preventDefault();
      letHandGo();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', letHandGo);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letHandGo);
      // Lent over this photo's tool, not the next one's.
      giveHandBack();
    };
  }, [photoId]);
}
