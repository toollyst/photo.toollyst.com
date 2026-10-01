import { useEffect } from 'react';

import { isLutFile } from '../../../shared/lib/lut-file';

import { openPhotoFiles } from '../model/open-photos';

/** Opens images, and `.cube` LUTs, pasted anywhere in the app (⌘V / Ctrl+V). */
export function usePastePhotos() {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])].filter(
        (file) => file.type.startsWith('image/') || isLutFile(file),
      );
      if (!files.length) return;
      event.preventDefault();
      void openPhotoFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}
