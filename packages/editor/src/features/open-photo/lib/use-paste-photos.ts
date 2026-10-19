import { useEffect } from 'react';

import { isProjectFile } from '../../../entities/photo';
import { isLutFile } from '../../../shared/lib/lut-file';
import { isPdfFile } from '../model/open-pdf';
import { isSwatchFile, openPhotoFiles } from '../model/open-photos';
import { isPsdFile } from '../model/open-psd';

/**
 * Opens images, `.cube` LUTs, swatch files, Photoshop files, PDFs and project files
 * pasted anywhere in the app (⌘V / Ctrl+V).
 */
export function usePastePhotos() {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])].filter(
        (file) =>
          file.type.startsWith('image/') ||
          isLutFile(file) ||
          isSwatchFile(file) ||
          isPsdFile(file) ||
          isPdfFile(file) ||
          isProjectFile(file),
      );
      if (!files.length) return;
      event.preventDefault();
      void openPhotoFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}
