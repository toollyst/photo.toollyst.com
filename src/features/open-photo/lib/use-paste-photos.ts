import { useEffect } from 'react';

import { openPhotoFiles } from '../model/open-photos';

/** Opens images pasted anywhere in the app (⌘V / Ctrl+V). */
export function usePastePhotos() {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])].filter((file) =>
        file.type.startsWith('image/'),
      );
      if (!files.length) return;
      event.preventDefault();
      void openPhotoFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}
