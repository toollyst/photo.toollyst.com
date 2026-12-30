import { paintedOn, paintStroke } from '@photo/doc';
import {
  isStepLocked,
  isStepOn,
  msg,
  type Photo,
  usePhotoStore,
} from '@photo/editor';
import type { Stroke, StrokeOnScreen } from '@photo/engine';

import { say } from '../../../shared/lib/say';
import {
  byHand,
  layStrokes,
  liftStrokes,
  useStrokes,
} from '../../../shared/model/strokes';
import { useBrushInHand } from './brush';
import type { LivePaint } from './live';

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Whether a stroke shows if painted now; when not, why, and what to do. */
export function canPaint(photoId: string): boolean {
  const photo = photoOf(photoId);
  if (!photo) return false;
  const step = paintedOn(photo);
  if (!step) {
    if (!useBrushInHand.getState().erase) return true;
    say(
      msg('No paint to take away'),
      msg(
        'Pick a layer of paint first. This takes away what is painted on it.',
      ),
    );
    return false;
  }
  if (isStepLocked(photo, step)) {
    say(msg('This layer is locked'), msg('Unlock it to paint on it.'));
    return false;
  }
  if (!isStepOn(photo, step)) {
    say(msg('This layer is hidden'), msg('Show it to paint on it.'));
    return false;
  }
  return true;
}

/** Puts a stroke on the photo, one undo: it is seen as it was painted until the photo is drawn with it. */
export function putStroke(photoId: string, stroke: Stroke, live: LivePaint) {
  const shown = live.shown();
  if (shown) layStrokes(photoId, [shown]);
  const made = byHand(photoId, () =>
    usePhotoStore
      .getState()
      .edit(photoId, (now, others) =>
        paintStroke(now, stroke, { name: 'Paint', others }),
      ),
  );
  const end = live.end();
  if (!shown) return;
  if (!made) {
    liftStrokes(photoId, [shown]);
    return;
  }
  // The last of it is still being painted.
  void end.then((cover) => {
    if (!useStrokes.getState()[photoId]?.laid.includes(shown)) return;
    const { kind } = shown.look;
    const look: StrokeOnScreen['look'] =
      kind === 'picture'
        ? { kind, picture: shown.look.picture }
        : kind === 'paint'
          ? { kind }
          : shown.look;
    layStrokes(photoId, cover ? [{ ...shown, look, cover }] : [], [shown]);
  });
}
