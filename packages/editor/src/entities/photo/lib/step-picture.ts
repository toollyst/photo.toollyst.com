import { ownEnd } from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { useEffect, useState } from 'react';

import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

/** The photo as opened, before any of its steps. */
const SOURCE = 'source';

/** The step whose picture is the photo's own, as its own settings make it, without what is on its layers; `source` with none. */
export const ownPictureOf = (photo: Pick<Photo, 'steps' | 'groups'>): string =>
  photo.steps[ownEnd(photo) - 1]?.id ?? SOURCE;

/**
 * Which picture the worker has now after a step (its id, or `source`): what
 * it is made from (`chain`), and whether it is a preview, a smaller copy of
 * the picture to come. Null while there is none. Another picture is another
 * of these.
 */
export function pictureAfter(
  photoId: string,
  step: string,
  { results } = usePhotoStore.getState(),
): { chain: string; preview: boolean } | null {
  if (step === SOURCE) return { chain: SOURCE, preview: false };
  const of = results[photoId];
  const preview = of?.previews?.[step]?.chain;
  if (preview) return { chain: preview, preview: true };
  const chain = of?.steps[step]?.chain;
  return chain ? { chain, preview: false } : null;
}

/**
 * An open photo's picture after a step, pixel for pixel. Null until it is
 * here; the last one while the next is drawn.
 */
export function useStepPicture(
  photoId: string,
  step: string | null,
): ImageBitmap | null {
  const of = usePhotoStore((s) => {
    if (!step || !s.photos[photoId]) return null;
    const now = pictureAfter(photoId, step, s);
    // The full picture is another one than its preview.
    return `${step} ${now?.preview ? 'preview ' : ''}${now?.chain ?? ''}`;
  });
  const [picture, setPicture] = useState<ImageBitmap | null>(null);

  useEffect(() => {
    if (!of) return;
    let wanted = true;
    const [key] = of.split(' ');
    renderEngine.frame(photoId, key, { preview: true }).then(
      (next) => {
        if (wanted) setPicture(next);
        else next.close();
      },
      // Not drawn yet: its own result asks again.
      () => {},
    );
    return () => {
      wanted = false;
    };
  }, [photoId, of]);
  useEffect(() => () => picture?.close(), [picture]);
  return picture;
}

/** An open photo's own picture: what the white balance dropper looks at. */
export const useOwnPicture = (photoId: string): ImageBitmap | null =>
  useStepPicture(
    photoId,
    usePhotoStore((s) => {
      const photo = s.photos[photoId];
      return photo ? ownPictureOf(photo) : null;
    }),
  );
