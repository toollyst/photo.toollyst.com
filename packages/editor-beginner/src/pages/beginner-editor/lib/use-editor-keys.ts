'use client';

import {
  isSupportedImage,
  isTypingTarget,
  placePictureFile,
  usePhotoStore,
} from '@photo/editor';
import { useEffect } from 'react';

import { closePop, endCrop } from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/stage/beginner';

/**
 * Keys and pastes while the editor is open: a pasted picture (JPEG, PNG,
 * WebP) goes on the photo as a layer rather than opening as a photo of its
 * own; anything else (a Photoshop file, a drawing, a HEIC photo, a LUT, a
 * project) is the studio's to open, as on Home. Escape
 * leaves what is going on (a popover over the dock, painting, a panel of the
 * photo's bar, the hand).
 */
export function useEditorKeys(photoId: string) {
  useEffect(() => {
    // Before the studio's own paste, which would open it as a new photo.
    const onPaste = (event: ClipboardEvent) => {
      if (usePhotoStore.getState().activeId !== photoId) return;
      const [file] = [...(event.clipboardData?.files ?? [])].filter(
        isSupportedImage,
      );
      if (!file) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const photo = usePhotoStore.getState().photos[photoId];
      if (photo) void placePictureFile(photo, file, file.name);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (isTypingTarget(event.target)) return;
      const view = useBeginner.getState();
      // An open sheet closes itself first.
      if (view.sheet) return;
      if (view.pop) closePop(photoId);
      else if (view.painting) view.setPainting(false);
      else if (view.panel === 'crop') endCrop(photoId);
      else if (view.panel) view.setPanel(null);
      else if (view.hand) view.setHand(false);
      else return;
      event.preventDefault();
    };
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [photoId]);
}
