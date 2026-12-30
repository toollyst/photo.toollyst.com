import { useEffect } from 'react';

import {
  openNewCanvas,
  openPhotosFromPicker,
} from '../../../features/open-photo';
import { keyCommand, PHOTO_KEYS } from '../../../shared/keymap';
import { behindModal, isTypingTarget } from '../../../shared/lib/keyboard';

/** Open a photo and New canvas by their keys (⌘O and ⌘N by default), on Home and over a photo. */
export function useOpeningKeys() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || behindModal()) return;
      // A key bound without ⌘ or ⌥ is the words' while typing.
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      if (plain && isTypingTarget(event.target)) return;
      const id = keyCommand(event);
      if (id === PHOTO_KEYS.open.id) {
        event.preventDefault();
        void openPhotosFromPicker();
      } else if (id === PHOTO_KEYS.newCanvas.id) {
        event.preventDefault();
        openNewCanvas();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
