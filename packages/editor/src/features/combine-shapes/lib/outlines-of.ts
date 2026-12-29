import { type Flow, frameOutline, isFlowProblem } from '@photo/doc';
import type { Outline } from '@photo/engine';

import { type Photo, photoPorts, usePhotoStore } from '../../../entities/photo';

/**
 * What a flow over the photo would make, as outlines in pixels of the
 * photo: the very edit, not kept. Null when it would make nothing.
 */
export async function outlinesOf<R extends string | string[]>(
  photoId: string,
  flowOf: (
    photo: Photo,
    ports: ReturnType<typeof photoPorts>,
  ) => Promise<Flow<R>>,
): Promise<Outline[] | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const ports = photoPorts(photoId);
  const flow = await flowOf(photo, ports);
  const edit = isFlowProblem(flow) ? null : flow.make(photo, []);
  if (!edit) return null;
  const made = new Set<string>([edit.result].flat());
  return edit.steps.flatMap((step) => {
    const outline = made.has(step.id) && frameOutline(step, ports.frame);
    return outline ? [{ path: outline.path, fillRule: outline.fillRule }] : [];
  });
}
