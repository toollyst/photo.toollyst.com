import type { PhotoDocument } from '@photo/engine-director';
import { useEffect, useState } from 'react';

import { usePhotoStore } from '../model/store';
import { renderDocument } from './render-steps';

let runs = 0;

/**
 * A document drawn on the photo's source apart from the photo itself (an
 * agent's proposal, a moment of a sample's making), as an object URL; null
 * while there is none. The last picture stays until the next one is ready,
 * so changes never flash blank. `rendering` is true while it is behind.
 */
export function useRenderedDocument(
  photoId: string,
  document: PhotoDocument | null | undefined,
  kind: string,
): { url: string | null; rendering: boolean } {
  const source = usePhotoStore((s) => s.photos[photoId]?.source.blob);
  const [shown, setShown] = useState<{ url: string; of: unknown } | null>(null);

  useEffect(() => {
    if (!document || !source) {
      setShown(null);
      return;
    }
    let stale = false;
    runs += 1;
    void renderDocument(`${kind}:${runs}`, source, document)
      .then((blob) => {
        if (stale) return;
        setShown({ url: URL.createObjectURL(blob), of: document });
      })
      .catch(() => {
        // A step that fails renders as the photo without it; nothing to show
        // differently here.
      });
    return () => {
      stale = true;
    };
  }, [document, source, kind]);

  // Let go of a picture once another replaces it, or it goes away.
  const url = shown?.url ?? null;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  return { url, rendering: !!document && shown?.of !== document };
}
