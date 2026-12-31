import {
  autoEdgeOf,
  changeEdge,
  clearEdge,
  dropHair,
  type EdgeNow,
  type Edit,
  edgeGround,
  edgeNow,
  findHair,
  hairNow,
  type PhotoDocument,
  paintEdge,
  refineMask,
} from '@photo/doc';
import { type EdgeStroke, renderEngine, sameData } from '@photo/engine';

import { areaBytes, layerFrame, usePhotoStore } from '../../../entities/photo';
import { findFlow, sayNone, useFinding } from '../model/find';
import { aimedAt, maskHeld } from '../model/mask-hold';

/*
 * The edge of what is selected refined by hand (Photoshop's Select and
 * Mask): the same edits as an agent's `refine`, none of them letting go of
 * a selection that has nothing left in it, as the value that took it away
 * brings it back. While a mask's edge is what is refined, they are that
 * mask's (`refineMask`).
 */

/** Makes an edit of the edge a hand is on: the selection's, or the mask's held. */
function editEdge(
  photoId: string,
  make: (doc: PhotoDocument) => Edit<unknown> | null,
  press?: string,
): boolean {
  const hold = maskHeld(photoId);
  const done = usePhotoStore.getState().edit(photoId, (photo) => {
    const edit: Edit<unknown> | null = hold?.refining
      ? refineMask(photo, { id: hold.id, picked: hold.row }, make)
      : make(photo);
    return (
      edit &&
      (press
        ? { ...edit, key: `area:${press}`, mergeAnyTime: true }
        : // A key of its own, for what is drawn of it to be in its undo.
          hold?.refining
          ? { ...edit, key: `mask-edge:${crypto.randomUUID()}` }
          : edit)
    );
  });
  return done !== undefined;
}

const frameOf = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo ? layerFrame(photo) : { width: 1, height: 1 };
};

/**
 * Changes values of the edge (`EdgeNow`: lengths in % of the shorter side).
 * `press` names a drag of one: all of it is one undo.
 */
export const refineEdge = (
  photoId: string,
  values: Partial<Omit<EdgeNow, 'strokes'>>,
  press?: string,
) =>
  editEdge(photoId, (doc) => changeEdge(doc, values, frameOf(photoId)), press);

/** Paints a stroke on the edge: one undo. */
export const strokeEdge = (photoId: string, stroke: EdgeStroke) =>
  editEdge(photoId, (doc) => paintEdge(doc, stroke));

/** Gives the edge the radius, and takes the specks away, that suit how it was selected (Auto): one undo. */
export const refineByItself = (photoId: string) =>
  editEdge(photoId, (doc) => {
    const { area } = doc;
    if (!area) return null;
    const frame = frameOf(photoId);
    const edit = changeEdge(doc, autoEdgeOf(area, frame), frame);
    return edit && { ...edit, key: undefined };
  });

/** Who asks the render worker for the hair along an edge. */
const HAIR = 'hair';

/**
 * Has the hair along the edge found by its model, once that is on this
 * device: one undo, once it is found. Stopped, everything is as it was.
 */
export const findEdgeHair = (photoId: string) =>
  findFlow(
    photoId,
    'hair',
    async (_, tell) => {
      const doc = aimedAt(photoId);
      const found = doc && findHair(doc, layerFrame(doc));
      if (!doc || !found?.area) return { problem: 'nothing' };
      const stop = useFinding.subscribe(({ now }) => {
        if (now?.photoId !== photoId || now.thing !== 'hair') {
          renderEngine.leaveAreaMask(photoId, HAIR);
        }
      });
      try {
        // Its answer is kept: the edit is drawn from it.
        const { data } = await areaBytes(
          photoId,
          { ...doc, area: edgeGround(found.area) },
          { of: HAIR, finding: tell },
        );
        // All of the picture, or none of it: nothing was looked along.
        if (data.every((value) => value === data[0])) {
          return { problem: 'empty' };
        }
      } finally {
        stop();
      }
      return {
        make: () => null,
        assets: [],
        still: () => sameData(aimedAt(photoId)?.area, doc.area),
      };
    },
    (made) => {
      if ('problem' in made) return sayNone('hair');
      editEdge(photoId, (doc) => findHair(doc, frameOf(photoId)));
    },
  );

/** Leaves the edge as it was before its hair was found: one undo. */
export const dropEdgeHair = (photoId: string) => editEdge(photoId, dropHair);

/** Whether Auto would change anything of it: where its hair was found, the model did more. */
export function isAutoAlready(photoId: string): boolean {
  const photo = aimedAt(photoId);
  if (!photo?.area || hairNow(photo.area)) return true;
  const { radius, specks } = edgeNow(photo.area);
  const auto = autoEdgeOf(photo.area, layerFrame(photo));
  return radius === auto.radius && specks === auto.specks;
}

/** Puts the edge back as it was before anything of it was refined: one undo. */
export const clearRefined = (photoId: string) => editEdge(photoId, clearEdge);
