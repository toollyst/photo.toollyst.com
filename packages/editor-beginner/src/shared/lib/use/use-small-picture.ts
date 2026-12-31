import { pictureAfter, usePhotoStore } from '@photo/editor';
import type { Size } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import { smallPicture } from '../stage/small-picture';

/**
 * A small copy of an open photo's picture after a step (`source`: as it was
 * opened), its middle in the box's shape (device pixels): what small
 * pictures of the photo are made of, read once for all of them. Another
 * when the picture is; the last stays until then, and while the photo is
 * being calculated nothing is asked of it. Null until it is here.
 */
export function useSmallPicture(
  photoId: string,
  step: string | null,
  box: Size | null,
): ImageData | null {
  const made = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    if (!step || !photo || s.computing[photoId]) return null;
    if (step === 'source') return photo.source.url;
    return pictureAfter(photoId, step, s)?.chain ?? null;
  });
  const [picture, setPicture] = useState<ImageData | null>(null);
  /** Which one it is, or the last asked for. */
  const got = useRef('');
  const [width, height] = [box?.width ?? 0, box?.height ?? 0];
  useEffect(() => {
    if (!step || !made || !width || !height) return;
    const mine = `${photoId} ${step} ${made} ${width} ${height}`;
    // Calculated again, and the same: a drag of a layer over it.
    if (got.current === mine) return;
    got.current = mine;
    smallPicture(photoId, step, { width, height }, { preview: true }).then(
      (read) => {
        if (read && got.current === mine) setPicture(read.pixels);
      },
      () => {
        // Not drawn yet: its own result asks again.
        if (got.current === mine) got.current = '';
      },
    );
  }, [photoId, step, made, width, height]);
  return picture;
}
