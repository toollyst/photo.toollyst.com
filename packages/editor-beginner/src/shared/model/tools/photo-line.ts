import { isStepLocked, isStepOn, pathOnPicture } from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import { nearestOnPath, type PathData, type Size } from '@photo/engine';
import { useMemo } from 'react';

import type { XY } from '../../lib/stage/drag-on-stage';

/** The layer whose points can be edited, a path, a shape or a live paint, and its line in pixels of the photo. */
export type Line = { stepId: string; path: PathData; frame: Size };

export function lineOfPhoto(photo: Photo | undefined): Line | null {
  if (!photo) return null;
  // The stage, its options and a press ask of the same photo.
  let line = lines.get(photo);
  if (line === undefined) {
    line = readLine(photo);
    lines.set(photo, line);
  }
  return line;
}

const lines = new WeakMap<Photo, Line | null>();

function readLine(photo: Photo): Line | null {
  if (photo.selection.kind !== 'step') return null;
  const { stepId } = photo.selection;
  const step = photo.steps.find(({ id }) => id === stepId);
  if (!step || isStepLocked(photo, step)) return null;
  const frame = layerFrame(photo);
  const path = pathOnPicture(photo, stepId, frame, true);
  return path?.length ? { stepId, path, frame } : null;
}

/** `lineOfPhoto` while rendering. */
export function useLine(photoId: string): Line | null {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return useMemo(() => lineOfPhoto(photo), [photo]);
}

/** The topmost path or shape whose line is under a press; with `livePaint`, a live paint's too. */
export function lineUnder(
  photoId: string,
  at: XY,
  reach: number,
  livePaint = false,
): string | null {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const frame = layerFrame(photo);
  for (const step of [...photo.steps].reverse()) {
    if (!isStepOn(photo, step) || isStepLocked(photo, step)) continue;
    const path = pathOnPicture(photo, step.id, frame, livePaint);
    const near = path && nearestOnPath(path, at);
    if (near && near.distance <= reach) return step.id;
  }
  return null;
}
