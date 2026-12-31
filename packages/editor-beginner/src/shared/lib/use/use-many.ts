import type { Selection } from '@photo/doc';
import { usePhotoStore, usePicked } from '@photo/editor';

/** What was selected as the picks were made. */
let pickedAt: Selection | undefined;

usePicked.subscribe(({ photoId, ids }, before) => {
  if (ids === before.ids) return;
  pickedAt = usePhotoStore.getState().photos[photoId ?? '']?.selection;
});

const idOf = (selection: Selection | undefined) =>
  selection?.kind === 'step'
    ? selection.stepId
    : selection?.kind === 'group'
      ? selection.groupId
      : selection?.kind;

/**
 * Whether several things are picked together on the photo: then no one
 * layer's settings show, which would say wrongly what they change. Picks
 * stay when a layer is selected otherwise (in the stack, by an agent): from
 * then on it is that layer.
 */
export function useManyPicked(photoId: string): boolean {
  const picked = usePicked((s) => s.photoId === photoId && s.ids.length > 1);
  const selected = usePhotoStore((s) => idOf(s.photos[photoId]?.selection));
  return picked && selected === idOf(pickedAt);
}
