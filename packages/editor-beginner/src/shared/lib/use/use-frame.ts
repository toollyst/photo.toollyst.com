import { layerFrame, usePhotoStore } from '@photo/editor';
import type { Size } from '@photo/engine';
import { useMemo } from 'react';

/** How many pixels the picture an area is drawn on is, the same object for as long as it is. */
export function useFrame(photoId: string): Size {
  const width = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo ? layerFrame(photo).width : 1;
  });
  const height = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo ? layerFrame(photo).height : 1;
  });
  return useMemo(() => ({ width, height }), [width, height]);
}
