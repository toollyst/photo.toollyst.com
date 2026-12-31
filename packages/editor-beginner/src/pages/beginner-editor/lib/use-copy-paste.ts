'use client';

import {
  addLayer,
  behindModal,
  holdsLayers,
  isSupportedImage,
  isTypingTarget,
  pastesHeld,
  placePictureFile,
  putSvgOnPhoto,
  selectedLayerIds,
  startCopies,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { useEffect } from 'react';
import { showColumnForLayer } from '../../../shared/model/column';
import { copyHere, cutHere, pasteHere } from '../../../shared/model/copying';
import { isOnArea } from '../../../shared/model/tools/area-work';

/** Letters of the page selected by hand (a help's, a list's): the browser's to copy. */
const lettersSelected = () => !!window.getSelection()?.toString();

/** Words copied elsewhere, on a text layer of their own; an SVG drawing's, as its layers. */
function pasteWords(photoId: string, text: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text)) {
    try {
      if (putSvgOnPhoto(photoId, { name: 'Drawing.svg', text })) {
        showColumnForLayer();
      }
      return;
    } catch {
      // Not a drawing after all: its words.
    }
  }
  usePhotoStore.getState().select(photoId, { kind: 'output' });
  const now = usePhotoStore.getState().photos[photoId];
  const made =
    now &&
    addLayer(now, {
      toolId: 'layer:text',
      name: translate('Text'),
      values: { text: text.trim() },
    });
  if (made) showColumnForLayer();
}

/**
 * ⌘C, ⌘X and ⌘V while the editor is open, as the system says them: its
 * keys, and the app's Edit menu. A picture from another app goes on the
 * photo as a layer, words as a text; anything else (a Photoshop file, a
 * HEIC photo, a LUT, a project) is the studio's to open, as on Home.
 */
export function useCopyPaste(photoId: string) {
  useEffect(() => startCopies(), []);
  useEffect(() => {
    const isHere = (event: Event) =>
      usePhotoStore.getState().activeId === photoId &&
      !isTypingTarget(event.target) &&
      !behindModal();
    const onCopy = (event: ClipboardEvent) => {
      if (event.defaultPrevented || !isHere(event) || lettersSelected()) return;
      const cuts = event.type === 'cut';
      const photo = usePhotoStore.getState().photos[photoId];
      if (!photo) return;
      if (!isOnArea(photoId) && !selectedLayerIds(photo).length) return;
      event.preventDefault();
      void (cuts ? cutHere(photoId) : copyHere(photoId));
    };
    // Before the studio's own paste, which would open it as a new photo.
    const onPaste = (event: ClipboardEvent) => {
      if (usePhotoStore.getState().activeId !== photoId) return;
      const typing = !isHere(event);
      const files = [...(event.clipboardData?.files ?? [])];
      const [picture] = files.filter(isSupportedImage);
      const text = event.clipboardData?.getData('text/plain') ?? '';
      const holds = !typing && holdsLayers();
      if (!picture && (files.length || typing)) return;
      if (!picture && !holds && !text.trim()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void (async () => {
        if (holds && (await pastesHeld(files, text))) {
          return pasteHere(photoId);
        }
        const photo = usePhotoStore.getState().photos[photoId];
        if (picture && photo) {
          await placePictureFile(photo, picture, picture.name);
          showColumnForLayer();
        } else if (text.trim()) pasteWords(photoId, text);
      })().catch((error: unknown) => {
        console.warn('Paste', error);
        toast.add({ type: 'error', title: translate('Couldn’t paste it') });
      });
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('paste', onPaste, true);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('paste', onPaste, true);
    };
  }, [photoId]);
}
