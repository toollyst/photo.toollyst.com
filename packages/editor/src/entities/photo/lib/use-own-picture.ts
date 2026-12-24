import { ownEnd } from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { useEffect, useState } from 'react';

import { usePhotoStore } from '../model/store';

/**
 * An open photo's own picture, pixel for pixel, as its own settings make
 * it now, without what is on its layers: what the white balance dropper
 * looks at. Null until it is here; the last one while the next is drawn.
 */
export function useOwnPicture(photoId: string): ImageBitmap | null {
  /** The step whose picture it is, and which picture of it. */
  const of = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    if (!photo) return null;
    const key = photo.steps[ownEnd(photo) - 1]?.id;
    if (!key) return 'source';
    const results = s.results[photoId];
    const preview = results?.previews?.[key]?.chain;
    // The full picture is another one than its preview.
    return preview
      ? `${key} preview ${preview}`
      : `${key} ${results?.steps[key]?.chain ?? ''}`;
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
