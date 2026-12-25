import { usePhotoStore } from '../../../entities/photo';

/** The formats a picture can be see-through in. */
const CLEAR = new Set([
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/tiff',
  'image/svg+xml',
]);

/** Whether an open photo can be see-through, placed on another: by its file's format, or cut out itself. */
export function canBeClear(photoId: string): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  return (
    !!photo &&
    (CLEAR.has(photo.source.type) ||
      photo.steps.some(
        ({ toolId, values }) =>
          toolId === 'layer:cutout' && values.background === 'transparent',
      ))
  );
}
