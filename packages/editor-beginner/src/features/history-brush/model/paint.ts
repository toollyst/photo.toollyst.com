import type { HistoryState } from '@photo/doc';
import {
  addPiece,
  dropPieces,
  heldTool,
  paintedPicture,
  paintMomentBack,
  preparePainted,
  usePhotoStore,
  useTools,
} from '@photo/editor';
import type { Stroke, StrokeOnScreen } from '@photo/engine';
import { create } from 'zustand';

import type { NoBefore } from '../../../shared/model/stage/before';
import {
  layersAt,
  type Moment,
  momentFor,
  pickMoment,
} from '../../../shared/model/stage/moments';
import {
  byHand,
  layStrokes,
  liftStrokes,
} from '../../../shared/model/tools/strokes';

export const HISTORY_BRUSH = 'history-brush';

type State = {
  /** How soft the strokes' edge is, 0–100. */
  soft: number;
  /** Why the last stroke on a photo painted nothing. */
  failed: Readonly<Record<string, NoBefore | null>>;
};

export const useHistoryBrush = create<State>(() => ({
  soft: 40,
  failed: {},
}));

const fail = (photoId: string, why: NoBefore | null) =>
  useHistoryBrush.setState(({ failed }) => ({
    failed: { ...failed, [photoId]: why },
  }));

/** The pictures the brush paints with, by photo: the photo as it was, and what is under its layer. */
type Pictures = { was: ImageBitmap | null; under: ImageBitmap | null };
const pictures = new Map<string, Pictures>();

/** What the strokes let go of show until the photo is drawn with them. */
export function paintsWith(photoId: string, now: Pictures) {
  pictures.set(photoId, now);
  return () => {
    if (pictures.get(photoId) === now) pictures.delete(photoId);
  };
}

/** Strokes as they are seen meanwhile: with pictures of their own, as the tool may be put down. */
function shownAs(photoId: string, strokes: readonly Stroke[]) {
  const copies = new Map<ImageBitmap, OffscreenCanvas>();
  return strokes.map((stroke): StrokeOnScreen => {
    const { was, under } = pictures.get(photoId) ?? { was: null, under: null };
    const picture = stroke.erase ? under : was;
    if (!picture?.width) return { stroke, look: { kind: 'tint' } };
    let copy = copies.get(picture);
    if (!copy) {
      copy = new OffscreenCanvas(picture.width, picture.height);
      copy.getContext('2d')?.drawImage(picture, 0, 0);
      copies.set(picture, copy);
    }
    return { stroke, look: { kind: 'picture', picture: copy } };
  });
}

/** Strokes on the photo, one undo; they are seen as they were painted until it shows them. */
async function commit(
  photoId: string,
  from: HistoryState,
  strokes: readonly Stroke[],
) {
  if (!strokes.length) return;
  const shown = shownAs(photoId, strokes);
  layStrokes(photoId, shown);
  const failed = (why: NoBefore | null) => {
    liftStrokes(photoId, shown);
    fail(photoId, why);
  };
  try {
    const outcome = await byHand(photoId, () =>
      paintMomentBack(photoId, from, [...strokes]),
    );
    if (outcome.done) {
      fail(photoId, null);
      return;
    }
    const { problem } = outcome;
    failed(problem.problem === 'no-state' ? problem.why : null);
  } catch {
    failed('failed');
  }
}

/** Strokes that wait for the moment's picture to be drawn: the tool's until then, for Undo. */
const waiting = (photoId: string) =>
  heldTool(photoId) === HISTORY_BRUSH
    ? ((useTools.getState().hands[photoId]?.pieces ?? []) as readonly Stroke[])
    : [];

/** The strokes that wait, as they are by now, taken out of the hand and put on the photo. */
function commitWaiting(photoId: string, from: HistoryState) {
  const strokes = waiting(photoId);
  if (!strokes.length) return;
  // Seen all the while: they are laid before they are no longer the hand's.
  void commit(photoId, from, strokes);
  dropPieces(photoId);
}

/** The layers of the moment picked now; undefined once it is gone. */
const fromNow = (photoId: string) =>
  layersAt(photoId, momentFor('paint', photoId));

/** The photos whose picture is being drawn for strokes that wait. */
const drawing = new Set<string>();

/** Draws the moment's picture, and puts what waits on the photo: of another moment, once its own is drawn. */
async function drawForWaiting(photoId: string) {
  if (drawing.has(photoId)) return;
  drawing.add(photoId);
  try {
    while (waiting(photoId).length) {
      const from = fromNow(photoId);
      if (from === undefined) break;
      // Why it couldn't be is said as they are put on the photo.
      await preparePainted(photoId, from).catch(() => {});
      if (fromNow(photoId) === from) commitWaiting(photoId, from);
    }
  } finally {
    drawing.delete(photoId);
  }
}

/** One stroke more: on the photo at once, or, the first time a moment is painted from, once its picture is drawn, with those that came meanwhile. */
export function paint(photoId: string, stroke: Stroke) {
  const photo = usePhotoStore.getState().photos[photoId];
  const from = fromNow(photoId);
  if (!photo || from === undefined) return;
  const picture = paintedPicture(photo, from);
  if ('why' in picture) {
    fail(photoId, picture.why);
    return;
  }
  const waits = waiting(photoId).length > 0;
  if (picture.ready && !waits) {
    void commit(photoId, from, [stroke]);
    return;
  }
  // Nothing painted yet to take back.
  if (stroke.erase && !waits) return;
  addPiece(photoId, stroke);
  void drawForWaiting(photoId);
}

/** What waits as the tool is put down: on the photo all the same. */
export function finishPainting(photoId: string, strokes: readonly unknown[]) {
  const from = fromNow(photoId);
  if (from !== undefined) {
    void commit(photoId, from, strokes as readonly Stroke[]);
  }
}

/** Another moment to paint from: what waits is of the one before. */
export function paintFrom(photoId: string, moment: Moment) {
  const from = fromNow(photoId);
  if (from !== undefined) commitWaiting(photoId, from);
  fail(photoId, null);
  pickMoment('paint', photoId, moment);
}
