import {
  autoEdgeOf,
  changeEdge,
  clearEdge,
  type EdgeNow,
  edgeNow,
  paintEdge,
} from '@photo/doc';
import type { EdgeStroke } from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';

/*
 * The edge of what is selected refined by hand (Photoshop's Select and
 * Mask): the same edits as an agent's `refine`, none of them letting go of
 * a selection that has nothing left in it, as the value that took it away
 * brings it back.
 */

/**
 * Changes values of the edge (`EdgeNow`: lengths in % of the shorter side).
 * `press` names a drag of one: all of it is one undo.
 */
export const refineEdge = (
  photoId: string,
  values: Partial<Omit<EdgeNow, 'strokes'>>,
  press?: string,
) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = changeEdge(photo, values, layerFrame(photo));
    return (
      edit &&
      (press ? { ...edit, key: `area:${press}`, mergeAnyTime: true } : edit)
    );
  }) !== undefined;

/** Paints a stroke on the edge: one undo. */
export const strokeEdge = (photoId: string, stroke: EdgeStroke) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => paintEdge(photo, stroke)) !== undefined;

/** Gives the edge the radius, and takes the specks away, that suit how it was selected (Auto): one undo. */
export const refineByItself = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const { area } = photo;
    if (!area) return null;
    const frame = layerFrame(photo);
    const edit = changeEdge(photo, autoEdgeOf(area, frame), frame);
    return edit && { ...edit, key: undefined };
  }) !== undefined;

/** Whether Auto would change anything of it. */
export function isAutoAlready(photoId: string): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo?.area) return true;
  const { radius, specks } = edgeNow(photo.area);
  const auto = autoEdgeOf(photo.area, layerFrame(photo));
  return radius === auto.radius && specks === auto.specks;
}

/** Puts the edge back as it was before anything of it was refined: one undo. */
export const clearRefined = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, clearEdge) !== undefined;
