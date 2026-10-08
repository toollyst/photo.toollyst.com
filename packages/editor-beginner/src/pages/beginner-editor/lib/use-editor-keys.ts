'use client';

import { isTypingTarget, placePictureFile, usePhotoStore } from '@photo/editor';
import { useEffect } from 'react';

import { endCrop } from '../../../shared/lib/photo-tools';
import { useBeginner } from '../../../shared/model/beginner';

/**
 * Keys and pastes while the editor is open: a pasted picture goes on the
 * photo as a layer (rather than opening as a photo of its own), and Escape
 * leaves what is going on (painting, a panel of the photo's bar).
 */
export function useEditorKeys(photoId: string) {
  useEffect(() => {
    // Before the studio's own paste, which would open it as a new photo.
    const onPaste = (event: ClipboardEvent) => {
      if (usePhotoStore.getState().activeId !== photoId) return;
      const [file] = [...(event.clipboardData?.files ?? [])].filter((each) =>
        each.type.startsWith('image/'),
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
      if (view.painting) view.setPainting(false);
      else if (view.panel === 'crop') endCrop(photoId);
      else if (view.panel) view.setPanel(null);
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
