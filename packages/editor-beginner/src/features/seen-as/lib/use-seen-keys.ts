'use client';

import {
  behindModal,
  isTypingTarget,
  keyCommand,
  msg,
  type Photo,
  useEscape,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { say } from '../../../shared/lib/say';
import {
  endSeenAs,
  endSeenWay,
  toggleEyes,
  toggleInside,
  toggleLines,
  toggleMarks,
  toggleOnly,
  toggleOver,
  togglePixels,
  toggleTiled,
  useSeenAs,
} from '../../../shared/model/stage/seen-as';
import { insideOf, NOT_CUT } from '../model/inside';
import { SEEN_KEYS } from '../model/keys';
import { seePrintSize } from '../model/print-size';
import { keepView } from '../model/saved-views';

const DOES: Record<string, ((photo: Photo) => void) | undefined> = {
  [SEEN_KEYS.only.id]: ({ id }) => {
    if (!toggleOnly(id)) {
      say(SEEN_KEYS.only.what, msg('Select a layer first.'));
    }
  },
  [SEEN_KEYS.lines.id]: toggleLines,
  [SEEN_KEYS.pixels.id]: togglePixels,
  [SEEN_KEYS.inside.id]: (photo) => {
    if (insideOf(photo) || useSeenAs.getState().inside) toggleInside();
    else {
      say(SEEN_KEYS.inside.what, NOT_CUT);
    }
  },
  [SEEN_KEYS.protan.id]: () => toggleEyes('protan'),
  [SEEN_KEYS.deutan.id]: () => toggleEyes('deutan'),
  [SEEN_KEYS.tritan.id]: () => toggleEyes('tritan'),
  [SEEN_KEYS.tiled.id]: ({ id }) => toggleTiled(id),
  [SEEN_KEYS.marks.id]: toggleMarks,
  [SEEN_KEYS.over.id]: ({ id }) => {
    if (!toggleOver(id)) {
      say(SEEN_KEYS.over.what, msg('Open another photo too.'));
    }
  },
  [SEEN_KEYS.print.id]: seePrintSize,
  [SEEN_KEYS.keep.id]: keepView,
};

/** The keys of the other ways to see the photo, and Escape out of one. */
export function useSeenKeys(photoId: string) {
  useEscape('view', () => {
    if (!useSeenAs.getState().way) return false;
    endSeenWay();
    return true;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || behindModal()) return;
      const { activeId, photos } = usePhotoStore.getState();
      const photo = photos[photoId];
      if (activeId !== photoId || !photo) return;
      if (isTypingTarget(event.target)) return;
      const does = DOES[keyCommand(event) ?? ''];
      if (!does) return;
      event.preventDefault();
      does(photo);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);
  // Gone with the editor.
  useEffect(() => endSeenAs, []);
}
