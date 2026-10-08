import { useRenderedDocument } from '../../../entities/photo';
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
  return useRenderedDocument(photoId, draft, 'proposal');
}
