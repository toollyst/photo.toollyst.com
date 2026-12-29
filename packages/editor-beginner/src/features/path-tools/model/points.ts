import { isStepLocked, pathOnPicture, putPathOnPicture } from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  takeTool,
  usePhotoStore,
} from '@photo/editor';
import {
  cutPoints,
  deletePoints,
  isSmooth,
  joinPoints,
  movePoints,
  type PathData,
  type PathPlaceAt,
  type Size,
  setPointSmooth,
} from '@photo/engine';
import { useMemo } from 'react';
import { create } from 'zustand';

import { placesIn, pointIn } from '../lib/hit';
import { POINTS } from './draw';

type Picked = { stepId: string | null; at: readonly PathPlaceAt[] };

const NONE: Picked = { stepId: null, at: [] };

/** The points picked of the layer whose points are edited; never saved, and no edit. */
export const usePickedPoints = create<Picked>(() => NONE);

export const pickPoints = (stepId: string, at: readonly PathPlaceAt[]) =>
  usePickedPoints.setState({ stepId, at });

/** Lets go of them; false when none were picked. */
export function letPointsGo(): boolean {
  if (!usePickedPoints.getState().at.length) return false;
  usePickedPoints.setState(NONE);
  return true;
}

/** The layer whose points can be edited, a path or a shape, and its line in pixels of the photo. */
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
  const path = pathOnPicture(photo, stepId, frame);
  return path?.length ? { stepId, path, frame } : null;
}

const lineHere = (photoId: string) =>
  lineOfPhoto(usePhotoStore.getState().photos[photoId]);

/** `lineOfPhoto` while rendering. */
export function useLine(photoId: string): Line | null {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return useMemo(() => lineOfPhoto(photo), [photo]);
}

/** Those picked that the line still has (an undo may have taken some). */
export function usePickedOf(line: Line | null): readonly PathPlaceAt[] {
  const { stepId, at } = usePickedPoints();
  return useMemo(
    () =>
      line && stepId === line.stepId
        ? at.filter((place) => pointIn(line.path, place))
        : NONE.at,
    [line, stepId, at],
  );
}

const pickedOf = (line: Line) => {
  const { stepId, at } = usePickedPoints.getState();
  return stepId === line.stepId
    ? at.filter((place) => pointIn(line.path, place))
    : [];
};

/**
 * Puts the line back as it was edited; the layer's id, a new one for what
 * was a shape, whose points stay picked. Null when the layer is gone.
 */
export function putLine(
  photoId: string,
  { stepId, frame }: Line,
  path: PathData,
  { label, key }: { label?: string; key?: string } = {},
): string | null {
  const made =
    usePhotoStore.getState().edit(photoId, (now) => {
      const edit = putPathOnPicture(now, stepId, path, frame, label);
      return (
        edit && {
          ...edit,
          // Seen at the size of the screen first, under the hand.
          live: true,
          ...(key ? { key } : {}),
        }
      );
    }) ?? null;
  if (made && made !== stepId && usePickedPoints.getState().stepId === stepId) {
    usePickedPoints.setState({ stepId: made });
  }
  return made;
}

/** What is done with the points picked, by a button or a key. */
export type Deed =
  | 'smooth'
  | 'corner'
  | 'delete'
  | 'cut'
  | 'join'
  | 'level'
  | 'upright';

const LABELS: Record<Deed, string> = {
  smooth: msg('Smooth point'),
  corner: msg('Corner point'),
  delete: msg('Delete point'),
  cut: msg('Cut path'),
  join: msg('Join path ends'),
  level: msg('Average points'),
  upright: msg('Average points'),
};

/** How near two ends are the same point when joined, in pixels of the photo. */
const MEET = 0.5;

/** The line with something done with its points; null when that changes nothing. */
export function did(
  path: PathData,
  at: readonly PathPlaceAt[],
  deed: Deed,
): PathData | null {
  const points = at.flatMap((place) => pointIn(path, place) ?? []);
  if (!points.length) return null;
  const mean = (axis: 'x' | 'y') =>
    points.reduce((sum, point) => sum + point[axis], 0) / points.length;
  switch (deed) {
    case 'smooth':
    case 'corner': {
      const made = at.reduce(
        (now, { subpath, point }) =>
          setPointSmooth(now, subpath, point, deed === 'smooth') ?? now,
        path,
      );
      return made === path ? null : made;
    }
    case 'delete':
      return deletePoints(path, at);
    case 'cut':
      return cutPoints(path, at);
    case 'join':
      return joinPoints(path, at, MEET);
    case 'level':
      return points.length > 1 ? movePoints(path, at, { y: mean('y') }) : null;
    case 'upright':
      return points.length > 1 ? movePoints(path, at, { x: mean('x') }) : null;
  }
}

/** Which points stay picked: those a deed leaves in their places. */
const keeps = (deed: Deed) =>
  deed !== 'delete' && deed !== 'cut' && deed !== 'join';

export function doWithPoints(photoId: string, deed: Deed) {
  const line = lineHere(photoId);
  if (!line) return;
  const made = did(line.path, pickedOf(line), deed);
  if (!made) return;
  putLine(photoId, line, made, { label: LABELS[deed] });
  if (!keeps(deed)) letPointsGo();
}

/** A corner made smooth, a smooth point a corner. */
export function turnPoint(photoId: string, line: Line, place: PathPlaceAt) {
  const point = pointIn(line.path, place);
  if (!point) return;
  const deed = isSmooth(point) ? 'corner' : 'smooth';
  // An end has no way through: a curve that comes to it is all it can lose.
  const made =
    did(line.path, [place], deed) ?? did(line.path, [place], 'corner');
  if (made) putLine(photoId, line, made, { label: LABELS[deed] });
}

/** Every point of the line. */
export function pickAllPoints(photoId: string) {
  const line = lineHere(photoId);
  if (line) pickPoints(line.stepId, placesIn(line.path));
}

/** The point after the one picked, or before it, round from the last to the first. */
export function stepPoint(photoId: string, by: 1 | -1) {
  const line = lineHere(photoId);
  if (!line) return;
  const all = placesIn(line.path);
  const now = pickedOf(line).at(by > 0 ? -1 : 0);
  const at = now
    ? all.findIndex(
        ({ subpath, point }) => subpath === now.subpath && point === now.point,
      )
    : by > 0
      ? -1
      : 0;
  pickPoints(line.stepId, [all[(at + by + all.length) % all.length]]);
}

/** Takes the tool that edits points, when what is selected has some. */
export function editPoints(photoId: string) {
  if (lineHere(photoId)) takeTool(photoId, POINTS);
}
