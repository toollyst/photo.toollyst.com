import {
  addFrame,
  animationOf,
  chained,
  frameDocument,
  frameStarts,
  opacityOf,
  removeFrame,
  setFrame,
} from '@photo/doc';
import { type Photo, seekTimeline, usePhotoStore } from '@photo/editor';
import type { FrameChange } from '@photo/engine';

import { editMotion, useMotion } from './motion';

/*
 * A photo's frames, worked on one at a time: which is shown, and how its
 * layers are in it. The document is what they all begin from.
 */

/** The frame shown at a time. */
export function frameAt(photo: Photo, time: number): number {
  const starts = frameStarts(photo) ?? [0, 0];
  const next = starts.findIndex((start) => start > time + 1e-6);
  return next < 0 ? starts.length - 2 : next - 1;
}

/** Goes to a frame, and picks it alone. */
export function goToFrame(photoId: string, index: number) {
  const photo = usePhotoStore.getState().photos[photoId];
  const starts = photo && frameStarts(photo);
  if (!starts) return;
  const to = Math.max(0, Math.min(starts.length - 2, index));
  seekTimeline(starts[to]);
  useMotion.setState({ frames: [to] });
}

/** A copy of the frame shown after it, and there; with none yet, a first and a second. */
export function putFrame(photoId: string, shown: number) {
  const at = usePhotoStore
    .getState()
    .edit(photoId, (photo) =>
      addFrame(photo, animationOf(photo) ? { at: shown + 1, from: shown } : {}),
    );
  if (typeof at === 'number') goToFrame(photoId, at);
}

/** The frames picked taken away, the last of them first. */
export function takeFrames(photoId: string, frames: readonly number[]) {
  const down = [...frames].sort((a, b) => b - a);
  editMotion(photoId, (photo) =>
    chained(
      photo,
      down.map((index) => (now) => removeFrame(now, index)),
    ),
  );
  goToFrame(photoId, Math.min(...frames));
}

/** How long the frames picked each show, in seconds. */
export const timeFrames = (
  photoId: string,
  frames: readonly number[],
  seconds: number,
) =>
  editMotion(photoId, (photo) =>
    chained(
      photo,
      frames.map(
        (index) => (now) => setFrame(now, index, { delay: seconds * 1000 }),
      ),
    ),
  );

/** How a layer is in a frame. */
export function inFrame(photo: Photo, index: number, id: string) {
  const change = animationOf(photo)?.animation.frames[index]?.changes.find(
    (each) => each.id === id,
  );
  const shown = frameDocument(photo, index);
  const step = shown.steps.find((each) => each.id === id);
  return {
    dx: change?.dx ?? 0,
    dy: change?.dy ?? 0,
    opacity: change?.opacity ?? opacityOf(photo, id),
    hidden: !(shown.groups[id]?.enabled ?? step?.enabled ?? true),
  };
}

/** Changes layers in a frame only. */
export const changeInFrame = (
  photoId: string,
  index: number,
  changes: FrameChange[],
) => editMotion(photoId, (photo) => setFrame(photo, index, { changes }));
