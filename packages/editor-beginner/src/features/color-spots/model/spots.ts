import { isStepLocked, type Step, selectedThing } from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import { type FreeformPoint, type Size, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { useMemo } from 'react';

import { colorShown } from '../../../shared/lib/stage/color-shown';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import {
  pickedNow,
  pickPoints,
} from '../../../shared/model/tools/picked-points';

/*
 * The colors a person puts on a black-and-white photo that is colored: each
 * at a place of the photo (0–1), over what is near it and as light.
 */

export const COLOR_SPOTS = 'color-spots';
export const COLORIZE_TOOL = 'layer:colorize';

export type Spots = {
  stepId: string;
  frame: Size;
  points: readonly FreeformPoint[];
};

export const colorizeOf = (photo: Photo | undefined): Step | null => {
  const step = photo && selectedThing(photo);
  return step?.toolId === COLORIZE_TOOL ? step : null;
};

function spotsOf(photo: Photo | undefined): Spots | null {
  const step = colorizeOf(photo);
  const tool = step && getTool(step.toolId);
  if (!photo || !tool || isStepLocked(photo, step)) return null;
  return {
    stepId: step.id,
    frame: layerFrame(photo),
    points: (valuesOf(tool, step).points ?? []) as FreeformPoint[],
  };
}

export const spotsNow = (photoId: string) =>
  spotsOf(usePhotoStore.getState().photos[photoId]);

export function useSpots(photoId: string): Spots | null {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return useMemo(() => spotsOf(photo), [photo]);
}

/** One undo while the same goes on; `apart`: its own. */
export function putSpots(
  photoId: string,
  points: readonly FreeformPoint[],
  apart = false,
) {
  const now = spotsNow(photoId);
  if (!now) return;
  usePhotoStore
    .getState()
    .editStepProp(photoId, now.stepId, 'layer.points', points, {
      separate: apart,
    });
}

/** The colors picked changed as said. */
export function changeSpots(photoId: string, change: Partial<FreeformPoint>) {
  const now = spotsNow(photoId);
  if (!now) return;
  const picked = pickedNow(now.stepId);
  putSpots(
    photoId,
    now.points.map((point, index) => {
      if (!picked.includes(index)) return point;
      const { swatch, ...own } = point;
      // Another color is no longer that swatch's.
      return { ...(change.color || !swatch ? own : point), ...change };
    }),
  );
}

/** How far a new one reaches, % of the shorter side. */
const SPREAD = 12;

/** One more there, in the color the photo has there; picked. */
export function addSpot(photoId: string, at: XY): number {
  const now = spotsNow(photoId);
  if (!now) return -1;
  const { points, stepId, frame } = now;
  const pixel = { x: at.x * frame.width, y: at.y * frame.height };
  const color = colorShown(photoId, pixel, frame) ?? '#808080';
  putSpots(photoId, [...points, { ...at, color, spread: SPREAD }], true);
  pickPoints(stepId, [points.length]);
  return points.length;
}

/** Those picked taken away. */
export function removeSpots(photoId: string) {
  const now = spotsNow(photoId);
  if (!now) return;
  const picked = pickedNow(now.stepId);
  if (!picked.length) return;
  putSpots(
    photoId,
    now.points.filter((_, index) => !picked.includes(index)),
    true,
  );
  pickPoints(now.stepId, []);
}
