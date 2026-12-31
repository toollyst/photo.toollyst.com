import { editStepProps, propsOf, type Step } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import {
  goesRound,
  linesOf,
  type Polyline,
  pointsOfProfile,
  type Size,
  type WidthPoint,
  type WidthProfile,
  withWidthPoint,
} from '@photo/engine';
import { useMemo } from 'react';
import { create } from 'zustand';

import { lineOfPhoto } from '../../../shared/model/tools/photo-line';

/** The line whose width is changed: the shape or path selected, in pixels of the photo. */
export type WideLine = {
  stepId: string;
  frame: Size;
  lines: readonly (Polyline | null)[];
  /** It has no end: its width goes on round. */
  closed: boolean;
  /** How thick it is at 100 %, in pixels. */
  width: number;
  /** Its width points, those of its profile when it has one. */
  points: readonly WidthPoint[];
};

/** What a line without an outline gets as its width is first changed, % of the shorter side. */
const FIRST = 1;

const shortOf = ({ width, height }: Size) => Math.min(width, height);

const stepIn = (photo: Photo, stepId: string): Step | undefined =>
  photo.steps.find(({ id }) => id === stepId);

const drawn = new WeakMap<object, readonly (Polyline | null)[]>();

export function wideLineOf(photo: Photo | undefined): WideLine | null {
  const line = lineOfPhoto(photo);
  const step = photo && line && stepIn(photo, line.stepId);
  const props = step && propsOf(step);
  if (!line || !props) return null;
  // The same line is walked once, however its width changes.
  let lines = drawn.get(line.path);
  if (!lines) {
    lines = linesOf(line.path);
    drawn.set(line.path, lines);
  }
  return {
    stepId: line.stepId,
    frame: line.frame,
    lines,
    closed: goesRound(lines),
    width: ((Number(props.strokeWidth) || 0) / 100) * shortOf(line.frame),
    points: pointsOfProfile(
      (props.widthProfile ?? 'uniform') as WidthProfile,
      (props.widthPoints ?? []) as WidthPoint[],
    ),
  };
}

export function useWideLine(photoId: string): WideLine | null {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return useMemo(() => wideLineOf(photo), [photo]);
}

/** How far along the line, %, what a hand does to its width reaches to each side. */
export const useWidthReach = create<{ reach: number }>(() => ({ reach: 25 }));

/** Whether a pull changes only the side it is on, as with ⌥ held: a finger has no key. */
export const useWidthSide = create<{ alone: boolean }>(() => ({
  alone: false,
}));

/** The line's width points with one at a place, and what holds the line past its reach. */
export const withPlace = (line: WideLine, at: number, near = 0) =>
  withWidthPoint(line.points, at, {
    near,
    reach: useWidthReach.getState().reach,
    closed: line.closed,
  });

/** The width point picked, of which layer; never saved, and no edit. */
export const usePickedWidth = create<{ stepId: string | null; index: number }>(
  () => ({ stepId: null, index: -1 }),
);

export const pickWidth = (stepId: string, index: number) =>
  usePickedWidth.setState({ stepId, index });

/** Lets go of it; false when none was picked. */
export function letWidthGo(): boolean {
  if (usePickedWidth.getState().index < 0) return false;
  usePickedWidth.setState({ stepId: null, index: -1 });
  return true;
}

/** The point picked that the line still has; -1 when none is. */
export function usePickedOn(line: WideLine | null): number {
  const { stepId, index } = usePickedWidth();
  return line && stepId === line.stepId && index < line.points.length
    ? index
    : -1;
}

/** Puts the line's width points as they are now: with none it is even. */
export function putWidths(
  photoId: string,
  stepId: string,
  points: readonly WidthPoint[],
  key?: string,
) {
  usePhotoStore.getState().edit(photoId, (now) => {
    const step = stepIn(now as Photo, stepId);
    const bare = step && !(Number(propsOf(step)?.strokeWidth) > 0);
    const edit = editStepProps(now, stepId, [
      ['layer.widthProfile', points.length ? 'custom' : 'uniform'],
      ['layer.widthPoints', points.map((point) => ({ ...point }))],
      // A width of nothing is no width to change.
      ...(bare ? ([['layer.strokeWidth', FIRST]] as [string, unknown][]) : []),
    ]);
    return (
      edit && {
        ...edit,
        label: 'Line width',
        live: true,
        ...(key ? { key } : {}),
      }
    );
  });
}

/** The selected line's points changed by a key or a button, one undo while the same goes on. */
export function changeWidths(
  photoId: string,
  change: (line: WideLine) => { points: readonly WidthPoint[]; index: number },
  key: string,
) {
  const line = wideLineOf(usePhotoStore.getState().photos[photoId]);
  if (!line) return;
  const { points, index } = change(line);
  putWidths(photoId, line.stepId, points, `widths:${key}:${line.stepId}`);
  pickWidth(line.stepId, index);
}
