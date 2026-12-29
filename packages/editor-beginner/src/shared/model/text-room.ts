import {
  editStepProps,
  pathOnPicture,
  type Step,
  setLetterSize,
  textBoxes,
} from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import {
  nearestAlong,
  type Placement,
  type Polyline,
  polylineOf,
  type Size,
  textLetters,
  walkLine,
} from '@photo/engine';
import { create } from 'zustand';

import { drawnProps, lettersHere } from './typing';

/*
 * Where a text's letters have room: its boxes, the line it runs along or the
 * shape it is in, and how many of them found none.
 */

/** The tool that puts the text selected on a line, or in a shape, a press picks. */
export const TEXT_ONTO = 'text-onto';
/** The tool that draws the next box a text runs on into. */
export const NEXT_BOX = 'next-text-box';

export type Onto = 'line' | 'shape';
export const useOnto = create<{ way: Onto; keep: boolean }>(() => ({
  way: 'line',
  keep: true,
}));

/** The box of a text the hand is on, when it has several. */
export const useTextBox = create<{ stepId: string | null; index: number }>(
  () => ({ stepId: null, index: 0 }),
);

const listed = (value: unknown) => Array.isArray(value) && value.length > 0;

export type TextRoom = {
  /** The boxes it flows through; none on a line, or filling its box. */
  boxes: Placement[];
  on: 'line' | 'shape' | null;
  /** How many of its letters found no room. */
  hidden: number;
};

export function textRoom(photo: Photo, step: Step, frame: Size): TextRoom {
  const props = drawnProps(photo, step);
  const boxes = textBoxes(photo, step.id);
  const on =
    props?.position !== 'free' || props.repeat === true
      ? null
      : listed(props.path)
        ? 'line'
        : listed(props.areaPath)
          ? 'shape'
          : null;
  return { boxes, on, hidden: hiddenIn(lettersHere(photo, step, frame)) };
}

const hiddenIn = (letters: ReturnType<typeof textLetters>) =>
  letters?.rows.reduce(
    (sum, { from, to, hidden }) => sum + (hidden ? to - from : 0),
    0,
  ) ?? 0;

/** The line a text runs along, in pixels of the photo. */
export function lineOfText(
  photo: Photo,
  step: Step,
  frame: Size,
): Polyline | null {
  const path = pathOnPicture(photo, step.id, frame, true);
  for (const subpath of path ?? []) {
    const line = polylineOf(subpath);
    if (line) return line;
  }
  return null;
}

/** So many times halved, a size is found to a thousandth. */
const HALVINGS = 14;

/** The biggest letters of a text that all find room; null when they do as they are, or none would. */
export function sizeThatFits(
  photo: Photo,
  step: Step,
  frame: Size,
): number | null {
  const props = drawnProps(photo, step);
  const now = lettersHere(photo, step, frame);
  if (!props || !now || !hiddenIn(now)) return null;
  const short = Math.min(frame.width, frame.height);
  const fits = (px: number) =>
    hiddenIn(textLetters({ ...props, size: (100 * px) / short }, frame)) === 0;
  let [least, most] = [now.px / 64, now.px];
  if (!fits(least)) return null;
  for (let i = 0; i < HALVINGS; i++) {
    const middle = Math.sqrt(least * most);
    if (fits(middle)) least = middle;
    else most = middle;
  }
  return least;
}

/** Makes the letters so much smaller that all of them show. */
export function fitText(photoId: string, stepId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (!photo || !step) return;
  const frame = layerFrame(photo);
  const px = sizeThatFits(photo, step, frame);
  if (!px) return;
  usePhotoStore
    .getState()
    .edit(photoId, (now) => setLetterSize(now, stepId, px, frame));
}

/** How far along its line, 0–100, the place nearest a point is. */
export function shareAlong(line: Polyline, at: { x: number; y: number }) {
  const length = line.sums.at(-1) ?? 0;
  return length ? (100 * nearestAlong(line, at.x, at.y).along) / length : 0;
}

/** Past this much of an open line, letters started there would soon have no room. */
const LATE = 60;

/**
 * How a text starts on a line pressed at a place: there, reading left to
 * right, whichever way the line was drawn; from the line's start when too
 * little of it is left.
 */
export function startOn(line: Polyline, at: { x: number; y: number }) {
  const share = shareAlong(line, at);
  const { angle } = walkLine(line).at((share * (line.sums.at(-1) ?? 0)) / 100);
  const pathFlip = Math.cos(angle) < -1e-6;
  const start = pathFlip ? 100 - share : share;
  return {
    pathFlip,
    pathStart: line.closed || start < LATE ? Math.round(10 * start) / 10 : 0,
  };
}

/**
 * A text read along its line the other way: on the other side of it, over the
 * same part, so none of its letters run out of the line by turning.
 */
export function otherSide(photo: Photo, step: Step, frame: Size) {
  const { pathFlip, pathStart } = step.values;
  const line = lineOfText(photo, step, frame);
  const letters = lettersHere(photo, step, frame);
  const end = letters?.caret(letters.length, true)?.[1];
  const flip = pathFlip === true;
  let last = line?.closed ? Number(pathStart ?? 0) : 100;
  if (line && end) {
    const share = shareAlong(line, { x: end[0], y: end[1] });
    last = flip ? 100 - share : share;
  }
  return { pathFlip: !flip, pathStart: Math.round(10 * (100 - last)) / 10 };
}

/** Sets values of a text, all of a drag one Undo. */
export function putRoom(
  photoId: string,
  stepId: string,
  values: Readonly<Record<string, unknown>>,
  key?: string,
) {
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = editStepProps(
      now,
      stepId,
      Object.entries(values).map(([name, value]) => [`layer.${name}`, value]),
    );
    return edit && { ...edit, label: 'Text layout', key, live: true };
  });
}
