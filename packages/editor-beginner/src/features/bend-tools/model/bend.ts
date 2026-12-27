import {
  bentBox,
  distortStep,
  type Edit,
  isBendable,
  type PhotoDocument,
  selectedThing,
  warpStep,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureAspect,
  usePhotoStore,
} from '@photo/editor';
import {
  applyAffine,
  applyHomography,
  invertAffine,
  invertHomography,
  type Placement,
  pictureMap,
  placementAffine,
  type Size,
  squareToQuad,
  unwarped,
  type WarpMesh,
  warpOf,
} from '@photo/engine';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/drag-on-stage';

/*
 * A picture laid on the photo, or a layer as one, bent by hand: through a
 * mesh (warp), or by its four corners (perspective).
 */

export const WARP = 'warp';
export const CORNERS = 'corners';

/** The picture, or the layer of several things, that is selected and can be bent; null when none is. */
export function bendable(photo: PhotoDocument): string | null {
  const thing = selectedThing(photo);
  return thing && isBendable(photo, thing.id) ? thing.id : null;
}

/** The width over the height of what a picture shows, where it keeps that in its box. */
function aspectOf(photo: PhotoDocument, stepId: string): number | undefined {
  const step = photo.steps.find(({ id }) => id === stepId);
  const [of] = Array.isArray(step?.values.photos) ? step.values.photos : [];
  return (typeof of === 'string' && pictureAspect(of)) || undefined;
}

export type Bent = {
  /** The box as it draws the picture now, and as it was before a warp. */
  box: Placement;
  flat: Placement;
  /** The warp there is, in 0–1 of that. */
  mesh: WarpMesh | null;
  frame: Size;
};

/** How a picture is bent now. */
export function bentOf(photo: Photo, stepId: string): Bent | null {
  const frame = layerFrame(photo);
  const box = bentBox(photo, stepId, frame, aspectOf(photo, stepId));
  return box && { box, flat: unwarped(box, frame), mesh: warpOf(box), frame };
}

/** Where a place of the box before its warp (0–1) is on the photo, 0–1. */
export const onPhoto = ({ flat, frame }: Bent, u: number, v: number): XY => {
  const [x, y] = pictureMap(flat, frame)(u, v);
  return { x: x / frame.width, y: y / frame.height };
};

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

/** Bends a picture through a mesh, in 0–1 of its box before any; null: none any more. */
export const putWarp = (
  photoId: string,
  stepId: string,
  mesh: WarpMesh | null,
  live = false,
) =>
  put(
    photoId,
    (now, frame) => warpStep(now, stepId, mesh, frame, aspectOf(now, stepId)),
    live,
  );

/** Puts a picture's corners on places of the photo, 0–1, clockwise from the top left; null: back as it was. */
export const putCorners = (
  photoId: string,
  stepId: string,
  corners: readonly XY[] | null,
  live = false,
) =>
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

/** How many points a mesh made by hand has, across and down: until one is moved, no mesh is kept that says so. */
export const useWarpGrid = create<{ columns: number; rows: number }>(() => ({
  columns: 4,
  rows: 4,
}));
