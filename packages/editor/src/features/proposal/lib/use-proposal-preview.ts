import { useEffect } from 'react';
import { useRenderedDocument } from '../../../entities/photo';
import { noteDrawing } from '../model/drawing';
import { useProposalStore } from '../model/store';

/**
 * The picture a photo's proposal gives, rendered apart from the photo, as an
 * object URL; null while there is none. The last picture stays until the
 * next one is ready, so changes never flash blank.
 */
export function useProposalPreview(photoId: string): {
  url: string | null;
  rendering: boolean;
} {
  const draft = useProposalStore((s) => s.proposals[photoId]?.draft);
  const { doing, ...shown } = useRenderedDocument(photoId, draft, 'proposal');
  useEffect(() => noteDrawing(photoId, doing), [photoId, doing]);
  useEffect(() => () => noteDrawing(photoId, null), [photoId]);
  return shown;
}
