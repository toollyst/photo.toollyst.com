'use client';

import {
  behindModal,
  dropPieces,
  heldTool,
  isSupportedImage,
  isTypingTarget,
  keyCommand,
  placePictureFile,
  putDown,
  SELECT,
  selectionChanged,
  selectOne,
  useEscape,
  usePhotoStore,
  usePieces,
} from '@photo/editor';
import { useEffect } from 'react';

import { useBeginner } from '../../../shared/model/beginner';
import { showColumnForLayer, toggleColumn } from '../../../shared/model/column';
import { COLUMN_KEY } from '../../../shared/model/column-key';

/**
 * Keys and pastes while the editor is open: a pasted picture (JPEG, PNG,
 * WebP) goes on the photo as a layer rather than opening as a photo of its
 * own; anything else (a Photoshop file, a drawing, a HEIC photo, a LUT, a
 * project) is the studio's to open, as on Home. Escape leaves
 * what is going on, one thing a press: a popover over the dock or a panel of
 * the photo's bar, what waits to be finished, the tool in hand, then what is
 * selected. Enter finishes what waits.
 */
export function useEditorKeys(photoId: string) {
  useEscape('form', () => {
    const { adjusting, cutting } = useBeginner.getState();
    useBeginner.setState({ adjusting: false, cutting: false });
    return adjusting || cutting;
  });
  const waiting = usePieces(photoId).length > 0;
  useEscape('work', () => {
    if (waiting) dropPieces(photoId);
    return waiting;
  });
  useEscape('tool', () => {
    if (heldTool(photoId) === SELECT) return false;
    putDown(photoId);
    return true;
  });
  useEscape('selection', () => {
    const selection = usePhotoStore.getState().photos[photoId]?.selection;
    if (!selection || selection.kind === 'output') return false;
    selectOne(photoId, { kind: 'output' });
    return true;
  });

  // Something else selected: a tool that is for one thing (Crop) is put down.
  const selection = usePhotoStore((s) => s.photos[photoId]?.selection);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked as the selection changes
  useEffect(() => selectionChanged(photoId), [photoId, selection]);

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
      if (!photo) return;
      void placePictureFile(photo, file, file.name);
      showColumnForLayer();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (keyCommand(event) === COLUMN_KEY.id && !behindModal()) {
        event.preventDefault();
        toggleColumn(photoId);
        return;
      }
      if (event.key !== 'Enter' || event.defaultPrevented) return;
      if (!waiting || isTypingTarget(event.target)) return;
      // A button's Enter presses it.
      if (event.target instanceof Element && event.target.closest('button, a'))
        return;
      event.preventDefault();
      putDown(photoId);
    };
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [photoId, waiting]);
}
