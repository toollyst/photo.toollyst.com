import { projectMaking, useRenderedDocument } from '../../../entities/photo';
import { useReplayStore } from '../model/replay';

/**
 * The moment of the making being watched, drawn on the photo, as an object
 * URL; null while the photo isn't being replayed. The last moment is the
 * photo as it is.
 */
export function useReplayPicture(photoId: string) {
  const watching = useReplayStore((s) => s.photoId === photoId);
  const at = useReplayStore((s) => s.at);
  const moment = watching ? projectMaking(photoId)?.steps[at] : undefined;
  return useRenderedDocument(photoId, moment?.document, 'replay');
}
