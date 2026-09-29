import { createPhoto, type Photo, usePhotoStore } from '@/src/entities/photo';
import { extensionFor, shortenMiddle } from '@/src/shared/lib/format';
import {
  isHeic,
  isSupportedImage,
  OPENABLE_IMAGE_ACCEPT,
} from '@/src/shared/lib/image';
import { toast } from '@/src/shared/ui/shadcn/toast';

import { heicToJpeg } from '../lib/heic';

/** Adds photos to the workspace and opens the last one. Returns the new photo ids. */
export async function openPhotoFiles(files: Iterable<File>): Promise<string[]> {
  const list = [...files];
  const supported = list.filter(
    (file) => isSupportedImage(file) || isHeic(file),
  );
  const skipped = list.length - supported.length;
  if (skipped > 0) {
    toast.add({
      type: 'warning',
      title: skipped === 1 ? '1 file skipped' : `${skipped} files skipped`,
      description: 'Open JPEG, PNG, WebP or HEIC photos.',
    });
  }

  const heic = supported.filter(isHeic).length;
  // Converting takes a moment, and the first time loads the decoder.
  const converting = heic
    ? toast.add({
        type: 'loading',
        title:
          heic === 1
            ? 'Converting the HEIC photo…'
            : `Converting ${heic} HEIC photos…`,
        timeout: 0,
      })
    : null;

  const photos: Photo[] = [];
  for (const file of supported) {
    const name = file.name || `pasted-photo.${extensionFor(file.type)}`;
    const heicFile = isHeic(file);
    try {
      const blob = heicFile ? await heicToJpeg(file) : file;
      photos.push(await createPhoto(blob, name));
    } catch {
      toast.add({
        type: 'error',
        title: `Couldn't open ${shortenMiddle(name)}`,
        description: heicFile
          ? 'This HEIC photo couldn’t be converted. Check your connection, or try another photo.'
          : 'The file may be damaged. Try another photo.',
      });
    }
  }
  if (converting) toast.close(converting);
  usePhotoStore.getState().addPhotos(photos);
  return photos.map((photo) => photo.id);
}

/** Opens the system file picker without needing an input in the page. */
export function pickPhotoFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = OPENABLE_IMAGE_ACCEPT;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), {
      once: true,
    });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

export async function openPhotosFromPicker(): Promise<string[]> {
  const files = await pickPhotoFiles();
  return files.length ? openPhotoFiles(files) : [];
}
