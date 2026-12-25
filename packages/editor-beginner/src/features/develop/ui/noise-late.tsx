'use client';

import { LENS_TOOL, noiseIsLate, ownStep } from '@photo/doc';
import { usePhotoStore, useT } from '@photo/editor';

/**
 * Said where the lens is set, of a photo made before its noise reduction
 * went under everything done to it: the model, minutes of it, runs again
 * at each change of what comes under it now.
 */
export function NoiseLate({ photoId }: { photoId: string }) {
  const t = useT();
  const late = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    if (!photo || !noiseIsLate(photo)) return false;
    // A lens made before lies over it.
    return ownStep(photo, LENS_TOOL)?.photoSide ?? true;
  });
  return late ? (
    <p
      data-noise-late
      className="m-0 text-xs text-warning [overflow-wrap:anywhere]"
    >
      {t(
        'AI noise reduction is over other changes here, so it runs again when the lens changes. Reset Noise and turn it on again to wait only once.',
      )}
    </p>
  ) : null;
}
