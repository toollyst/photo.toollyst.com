import { usePhotoStore } from '@photo/editor';

import { usePhotoPalette } from '../../../shared/lib/use/use-photo-palette';
import { useBucket } from './bucket';

const FIRST = '#ff8800';
/** How far apart a color's strongest and weakest channel are for it to be seen as one, not a gray (0–255). */
const COLORED = 64;

const isColored = (color: string) => {
  const rgb = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  return Math.max(...rgb) - Math.min(...rgb) >= COLORED;
};

/** The color the bucket paints with: the one picked, or the first of the photo's own that isn't a gray, as an empty canvas is and what is drawn on it. */
export function useBucketColor(photoId: string): string {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const own = usePhotoPalette(photo, 4);
  return useBucket((s) => s.color) ?? own.find(isColored) ?? FIRST;
}
