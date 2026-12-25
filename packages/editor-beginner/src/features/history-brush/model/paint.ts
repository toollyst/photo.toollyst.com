import type { HistoryState } from '@photo/doc';
import {
  addPiece,
  dropPieces,
  heldTool,
  paintedPicture,
  paintMomentBack,
  preparePainted,
  stepMade,
  usePhotoStore,
  useTools,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { create } from 'zustand';

import type { NoBefore } from '../../../shared/model/before';
import {
  layersAt,
  type Moment,
  momentFor,
  pickMoment,
} from '../../../shared/model/moments';

export const HISTORY_BRUSH = 'history-brush';

type State = {
  /** How soft the strokes' edge is, 0–100. */
  soft: number;
  /** Strokes that are the photo's already and aren't drawn on it yet, by photo. */
  fresh: Readonly<Record<string, readonly Stroke[]>>;
  /** Why the last stroke on a photo painted nothing. */
  failed: Readonly<Record<string, NoBefore | null>>;
};

export const useHistoryBrush = create<State>(() => ({
  soft: 40,
  fresh: {},
  failed: {},
}));

const fail = (photoId: string, why: NoBefore | null) =>
  useHistoryBrush.setState(({ failed }) => ({
    failed: { ...failed, [photoId]: why },
  }));

const setFresh = (
  photoId: string,
  change: (now: readonly Stroke[]) => readonly Stroke[],
) =>
  useHistoryBrush.setState(({ fresh }) => ({
    fresh: { ...fresh, [photoId]: change(fresh[photoId] ?? []) },
  }));

/** Frames the stage takes to show a picture that was just made. */
const SHOWN_IN = 3;

/** Strokes on the photo, one undo; they are seen as they were painted until it shows them. */
async function commit(
  photoId: string,
  from: HistoryState,
  strokes: readonly Stroke[],
) {
  if (!strokes.length) return;
  setFresh(photoId, (now) => [...now, ...strokes]);
  try {
    const outcome = await paintMomentBack(photoId, from, [...strokes]);
    if (!outcome.done) {
      const { problem } = outcome;
      fail(photoId, problem.problem === 'no-state' ? problem.why : null);
      return;
    }
    fail(photoId, null);
    await stepMade(photoId, outcome.result.stepId);
    for (let i = 0; i < SHOWN_IN; i++) {
      await new Promise((next) => requestAnimationFrame(next));
    }
  } catch {
    fail(photoId, 'failed');
  } finally {
    setFresh(photoId, (now) => now.filter((each) => !strokes.includes(each)));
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
  // Seen all the while: they are fresh before they are no longer the hand's.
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
