import { hasBlankBottom, isOneColor, type PhotoDocument } from '@photo/doc';
import { ownPictureOf, type Photo, photoPorts } from '@photo/editor';
import { useEffect } from 'react';
import { create } from 'zustand';

import { useLevels } from './counting';

/**
 * Whether the bottom of each photo, as it was opened, is a photo at all:
 * false where it is one color or clear (a new canvas, a drawing or a
 * Photoshop file opened, and one of these saved as a project and opened
 * again, whose file doesn't say so). Told by its picture, once: what a
 * photo was opened as never changes.
 */
const useBlank = create<Readonly<Record<string, boolean>>>(() => ({}));

/**
 * Whether there is no photo under a photo's layers; null until it is known.
 * `placed`: other photos make its bottom (`holdsPhotos`). `on`: whether it
 * is asked.
 */
export function useBlankBottom(
  photoId: string,
  placed: boolean,
  on = true,
): boolean | null {
  const known = useBlank((s) => s[photoId]);
  const counts = useLevels(photoId, 'source', {
    on: on && !placed && known === undefined,
  });
  useEffect(() => {
    if (counts) useBlank.setState({ [photoId]: isOneColor(counts) });
  }, [photoId, counts]);
  if (placed) return false;
  return known ?? (counts ? isOneColor(counts) : null);
}

/** The same for a press, which can't wait for a screen to be drawn again. */
export async function isBlankBottom(photo: Photo): Promise<boolean> {
  const known = useBlank.getState()[photo.id];
  if (known === false) return false;
  return hasBlankBottom(photo, photoPorts(photo.id));
}

/**
 * The step whose picture says what is lost: the photo's own, so white text
 * over it isn't a sky blown out; the finished picture where there is no
 * photo under it. Null while that isn't known.
 */
export const countedStep = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  blank: boolean | null,
): string | null =>
  blank === null
    ? null
    : blank
      ? (photo.steps.at(-1)?.id ?? 'source')
      : ownPictureOf(photo);
