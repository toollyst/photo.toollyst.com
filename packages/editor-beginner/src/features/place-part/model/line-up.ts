import {
  type Alignment,
  type AlignOptions,
  alignSteps,
  type PhotoDocument,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureAspect,
  usePhotoStore,
} from '@photo/editor';

/** Lines things up on a photo, as one undo; `live`: typed again, it is the same one. */
export function lineUp(
  photo: Photo,
  ids: readonly string[],
  how: Alignment,
  options: AlignOptions,
  key?: string,
) {
  const frame = layerFrame(photo);
  usePhotoStore.getState().edit(photo.id, (now: PhotoDocument) => {
    const made = alignSteps(now, ids, how, {
      frame,
      pictureAspect,
      ...options,
    });
    return made && (key ? { ...made, key } : made);
  });
}
