import { canvasChange, pixelMap, planeOf, type Step } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import {
  applyAffine,
  FLAT_PLANE,
  type PlaneEdges,
  planeFromCorners,
} from '@photo/engine';
import { useLayoutEffect } from 'react';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { selectedLayer } from '../../../shared/model/layer-values';

/*
 * The plane what is copied goes along (a wall, a floor), by its four
 * corners on the photo, clockwise from the one at the top left: from
 * farther down it comes in smaller. Each photo's own, for the tools that
 * copy, for this visit; the layers painted with it keep theirs.
 */

type Plane = { on: boolean; corners: readonly XY[] };

/** Before a hand puts them on anything. */
const FIRST: Plane = {
  on: false,
  corners: [
    { x: 0.25, y: 0.25 },
    { x: 0.75, y: 0.25 },
    { x: 0.75, y: 0.75 },
    { x: 0.25, y: 0.75 },
  ],
};

const usePlanes = create<Readonly<Record<string, Plane | undefined>>>(
  () => ({}),
);

export const usePlane = (photoId: string): Plane =>
  usePlanes((s) => s[photoId]) ?? FIRST;

/** As the layers keep it; null for corners that make none. */
export const edgesOf = (corners: readonly XY[]): PlaneEdges | null =>
  planeFromCorners(corners.flatMap(({ x, y }) => [x, y]));

export const cornersOf = ({ top, bottom }: PlaneEdges): XY[] => [
  { x: top.x1, y: top.y1 },
  { x: top.x2, y: top.y2 },
  { x: bottom.x2, y: bottom.y2 },
  { x: bottom.x1, y: bottom.y1 },
];

/** The plane a layer copies along; undefined where it copies straight across. */
export const planeIn = (step: Step | null | undefined) =>
  step ? planeOf(step.values) : undefined;

/** The plane for the next press; undefined while there is none. */
export const planeNow = (photoId: string): PlaneEdges | undefined => {
  const { on, corners } = usePlanes.getState()[photoId] ?? FIRST;
  return (on && edgesOf(corners)) || undefined;
};

export const putPlane = (photoId: string, corners: readonly XY[]) =>
  usePlanes.setState({ [photoId]: { on: true, corners } });

/** Turns it on where it was last, on that of a layer that has one (`of`), or in the middle; or off. */
export const switchPlane = (photoId: string, on: boolean, of?: PlaneEdges) =>
  usePlanes.setState((all) => {
    const now = all[photoId] ?? FIRST;
    return {
      [photoId]: {
        on,
        corners: on && of && now === FIRST ? cornersOf(of) : now.corners,
      },
    };
  });

/** The plane of a patch taken up is the one on the photo; a patch without one is taken up without. */
export function useStepPlane(photoId: string, step: Step | null) {
  const id = step?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: as it is taken up, not as it is changed
  useLayoutEffect(() => {
    if (!step) return;
    const plane = planeIn(step);
    if (plane) putPlane(photoId, cornersOf(plane));
    else if (usePlanes.getState()[photoId]?.on) switchPlane(photoId, false);
  }, [photoId, id]);
}

/** Has a patch copy along a plane; null: straight across. */
export const setPatchPlane = (
  photo: Photo,
  step: Step,
  plane: PlaneEdges | null,
) =>
  selectedLayer(photo, step).set({
    planeTop: (plane ?? FLAT_PLANE).top,
    planeBottom: (plane ?? FLAT_PLANE).bottom,
  });

// It goes with the photo's pixels as that is cropped or turned.
usePhotoStore.subscribe(({ photos }, { photos: was }) => {
  if (photos === was) return;
  for (const [id, plane] of Object.entries(usePlanes.getState())) {
    const [photo, before] = [photos[id], was[id]];
    if (!plane || photo === before) continue;
    if (!photo) usePlanes.setState({ [id]: undefined });
    else if (before && photo.steps !== before.steps) {
      const how = canvasChange(before, photo, photo.source);
      if (!how || how === 'lost') continue;
      const corners = plane.corners.map(({ x, y }) => {
        const [px, py] = applyAffine(
          pixelMap(how),
          x * how.from.width,
          y * how.from.height,
        );
        return { x: px / how.to.width, y: py / how.to.height };
      });
      usePlanes.setState({ [id]: { ...plane, corners } });
    }
  }
});
