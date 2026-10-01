import { useEffect, useState } from 'react';
import { renderDocument, usePhotoStore } from '../../../entities/photo';
import { useProposalStore } from '../model/store';

let runs = 0;

/**
 * The picture a photo's proposal gives, rendered apart from the photo, as an
 * object URL; null while there is none or it is still rendering. The last
 * picture stays until the next one is ready, so changes never flash blank.
 */
export function useProposalPreview(photoId: string): {
  url: string | null;
  rendering: boolean;
} {
  const draft = useProposalStore((s) => s.proposals[photoId]?.draft);
  const source = usePhotoStore((s) => s.photos[photoId]?.source.blob);
  const [shown, setShown] = useState<{ url: string; of: unknown } | null>(null);

  useEffect(() => {
    if (!draft || !source) {
      setShown(null);
      return;
    }
    let stale = false;
    runs += 1;
    void renderDocument(`proposal:${runs}`, source, draft)
      .then((blob) => {
        if (stale) return;
        setShown({ url: URL.createObjectURL(blob), of: draft });
      })
      .catch(() => {
        // A step that fails renders as the photo without it; nothing to show
        // differently here.
      });
    return () => {
      stale = true;
    };
  }, [draft, source]);

  // Let go of a picture once another replaces it, or the bar goes away.
  const url = shown?.url ?? null;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  return { url, rendering: !!draft && shown?.of !== draft };
}
