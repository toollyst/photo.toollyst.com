import {
  distortStep,
  type Edit,
  envelopeDistort,
  type PhotoDocument,
  takesEnvelope,
  warpStep,
} from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import {
  applyAffine,
  applyHomography,
  type Envelope,
  invertAffine,
  invertHomography,
  placementAffine,
  type Size,
  squareToQuad,
  type WarpMesh,
} from '@photo/engine';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import {
  aspectOf,
  type Bent,
  envelopeBox,
} from '../../../shared/model/tools/bent-box';

/*
 * A picture laid on the photo, a layer as one, or a shape, a path or a
 * text, bent by hand: through a mesh (warp), or by its four corners
 * (perspective). A picture keeps it in its box; the rest as an envelope
 * among their values, and are shapes and words still.
 */

export const WARP = 'warp';
export const CORNERS = 'corners';

/** Which place of the box before its warp is at a place of the photo. */
export function inBox({ flat, frame }: Bent, { x, y }: XY): XY | null {
  const back = invertAffine(placementAffine(flat, frame));
  if (!back) return null;
  const [u, v] = applyAffine(back, x * frame.width, y * frame.height);
  const quad = flat.corners && squareToQuad(flat.corners);
  if (!quad) return { x: u, y: v };
  const flatten = invertHomography(quad);
  if (!flatten) return null;
  const [s, t] = applyHomography(flatten, u, v);
  return { x: s, y: t };
}

/** `live`: the hand, or a slider, goes on with it. */
const put = (
  photoId: string,
  make: (now: PhotoDocument, frame: Size) => Edit | null,
  live: boolean,
) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = make(now, layerFrame(now as Photo));
    return edit && { ...edit, live };
  });

/** Puts an envelope on a shape, a path or a text; false for a picture, bent in its box. */
function putEnvelope(
  photoId: string,
  stepId: string,
  envelope: Envelope | null,
  live: boolean,
): boolean {
  const { photos, edit } = usePhotoStore.getState();
  const step = photos[photoId]?.steps.find(({ id }) => id === stepId);
  if (!takesEnvelope(step)) return false;
  edit(photoId, (now) => {
    const made = envelopeDistort(now, stepId, envelope);
    return made && { ...made, live, key: live ? made.key : undefined };
  });
  return true;
}

/** Bends a picture through a mesh, in 0–1 of its box before any; null: none any more. */
export const putWarp = (
  photoId: string,
  stepId: string,
  mesh: WarpMesh | null,
  live = false,
) => {
  const { made, ...by } = mesh ?? {};
  const envelope = !mesh ? null : made ? made : { mesh: by as WarpMesh };
  if (putEnvelope(photoId, stepId, envelope, live)) return;
  put(
    photoId,
    (now, frame) => warpStep(now, stepId, mesh, frame, aspectOf(now, stepId)),
    live,
  );
};

/** Puts a picture's corners on places of the photo, 0–1, clockwise from the top left; null: back as it was. */
export const putCorners = (
  photoId: string,
  stepId: string,
  corners: readonly XY[] | null,
  live = false,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (photo && step && takesEnvelope(step)) {
    const frame = layerFrame(photo);
    const box = envelopeBox(step, frame);
    const back = box && invertAffine(placementAffine(box, frame));
    if (!back) return;
    putEnvelope(
      photoId,
      stepId,
      corners && {
        corners: corners.flatMap(({ x, y }) =>
          applyAffine(back, x * frame.width, y * frame.height),
        ),
      },
      live,
    );
    return;
  }
  put(
    photoId,
    (now, frame) =>
      distortStep(
        now,
        stepId,
        corners?.flatMap(({ x, y }) => [x, y]) ?? null,
        frame,
        aspectOf(now, stepId),
      ),
    live,
  );
};

/** How many points a mesh made by hand has, across and down: until one is moved, no mesh is kept that says so. */
export const useWarpGrid = create<{ columns: number; rows: number }>(() => ({
  columns: 4,
  rows: 4,
}));
