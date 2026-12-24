import { isRawPhoto, useCameraData } from '@photo/editor';

/**
 * What a RAW's own values are set on, its camera data (`linear`), or why
 * they can't be moved yet: it is still read, or wasn't. Neither for any
 * other photo.
 */
export function useRawWait(photoId: string): {
  raw: boolean;
  linear: string | null;
  waiting: 'reading' | 'failed' | null;
} {
  const raw = isRawPhoto(photoId);
  const camera = useCameraData(photoId);
  const linear = camera?.state === 'ready' ? camera.linear : null;
  return {
    raw,
    linear,
    waiting:
      !raw || linear ? null : camera?.state === 'failed' ? 'failed' : 'reading',
  };
}
