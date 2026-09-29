import { createPhoto, type Photo, usePhotoStore } from '@/src/entities/photo';
import { extensionFor, shortenMiddle } from '@/src/shared/lib/format';
import {
  isSupportedImage,
  SUPPORTED_IMAGE_TYPES,
} from '@/src/shared/lib/image';
import { toast } from '@/src/shared/ui/shadcn/toast';

/** Adds photos to the workspace and opens the last one. Returns the new photo ids. */
export async function openPhotoFiles(files: Iterable<File>): Promise<string[]> {
  const list = [...files];
  const supported = list.filter(isSupportedImage);
  const skipped = list.length - supported.length;
  if (skipped > 0) {
    toast.add({
      type: 'warning',
      title: skipped === 1 ? '1 file skipped' : `${skipped} files skipped`,
      description: 'Open JPEG, PNG or WebP photos.',
    });
  }

  const photos: Photo[] = [];
  for (const file of supported) {
    const name = file.name || `pasted-photo.${extensionFor(file.type)}`;
    try {
      photos.push(await createPhoto(file, name));
    } catch {
      toast.add({
        type: 'error',
        title: `Couldn't open ${shortenMiddle(name)}`,
        description: 'The file may be damaged. Try another photo.',
      });
    }
  }
  usePhotoStore.getState().addPhotos(photos);
  return photos.map((photo) => photo.id);
}

/** Opens the system file picker without needing an input in the page. */
export function pickPhotoFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = SUPPORTED_IMAGE_TYPES.join(',');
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
