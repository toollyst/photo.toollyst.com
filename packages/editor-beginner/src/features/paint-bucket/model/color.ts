import { usePhotoStore } from '@photo/editor';

import { usePhotoPalette } from '../../../shared/lib/use-photo-palette';
import { useBucket } from './bucket';

const FIRST = '#ff8800';

/** The color the bucket paints with: the one picked, or the photo's own first. */
export function useBucketColor(photoId: string): string {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const [first = FIRST] = usePhotoPalette(photo, 4);
  return useBucket((s) => s.color) ?? first;
}
