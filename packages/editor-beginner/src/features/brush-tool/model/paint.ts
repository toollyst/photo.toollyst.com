import { isHeld, paintedOn, paintStroke } from '@photo/doc';
import {
  holdingLeave,
  isStepOn,
  layerFrame,
  msg,
  onSettle,
  type Photo,
  usePhotoStore,
} from '@photo/editor';
import { type Stroke, type StrokeOnScreen, tiledStrokes } from '@photo/engine';

import { say } from '../../../shared/lib/say';
import { OUTSIDE } from '../../../shared/model/stage/aim-words';
import {
  type Inside,
  insideFor,
  reaches,
} from '../../../shared/model/tools/inside';
import {
  byHand,
  cameStrokes,
  comeStrokes,
  layStrokes,
  liftStrokes,
  useStrokes,
} from '../../../shared/model/tools/strokes';
import { filesOfStroke, useBrushInHand } from './brush';
import type { LivePaint } from './live';
import { wetPainted } from './wet';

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
  if (isHeld(photo, step, 'content')) {
    say(msg('This layer is locked'), msg('Unlock it to paint on it.'));
    return false;
  }
  if (useBrushInHand.getState().erase && isHeld(photo, step, 'clear')) {
    say(
      msg('The clear parts of this layer are locked'),
      msg('Nothing can be taken off it. Paint on it, or unlock them.'),
    );
    return false;
  }
  if (!isStepOn(photo, step)) {
    say(msg('This layer is hidden'), msg('Show it to paint on it.'));
    return false;
  }
  return true;
}

/** Strokes that wait for what they are kept inside of to be drawn, by photo. */
const waiting = new Map<string, Promise<void>>();

onSettle((photoId) => waiting.get(photoId));

/** What a stroke is kept inside of; undefined where that is nothing of the photo, or it is all outside: which is said. */
function keptBy(photoId: string, stroke: Stroke, inside: Inside) {
  const photo = photoOf(photoId);
  // One painted again elsewhere may be in there where it isn't itself.
  if (
    photo &&
    inside &&
    (stroke.symmetry || reaches(stroke, inside.cover, layerFrame(photo)))
  ) {
    return inside.area;
  }
  say(...OUTSIDE);
  return undefined;
}

/** Puts a stroke on the photo, one undo: it is seen as it was painted until the photo is drawn with it. */
export function putStroke(photoId: string, stroke: Stroke, live: LivePaint) {
  const { selected } = live;
  const inside = selected && insideFor(photoId, selected);
  const before = waiting.get(photoId);
  const shown = live.shown();
  const end = live.end();
  if (!before && !inside) {
    put(photoId, stroke, shown, end);
    return;
  }
  if (!before && inside && 'inside' in inside) {
    const within = keptBy(photoId, stroke, inside.inside);
    if (within) put(photoId, { ...stroke, within }, shown, end);
    return;
  }
  // One after another, as they were painted.
  if (shown) comeStrokes(photoId, [shown]);
  const work = holdingLeave('bake', async () => {
    await before;
    const made = inside && (await inside);
    if (shown) cameStrokes(photoId, [shown]);
    if (!selected) {
      put(photoId, stroke, shown, end);
      return;
    }
    const now = made && 'inside' in made ? made.inside : made;
    const within = keptBy(photoId, stroke, now);
    if (within) put(photoId, { ...stroke, within }, shown, end, now);
  })
    .catch((error) => {
      if (shown) cameStrokes(photoId, [shown]);
      console.warn(error);
      say(
        msg('Nothing is painted'),
        msg('What is selected couldn’t be drawn. Try again.'),
      );
    })
    .finally(() => {
      if (waiting.get(photoId) === work) waiting.delete(photoId);
    });
  waiting.set(photoId, work);
}

function put(
  photoId: string,
  stroke: Stroke,
  seen: StrokeOnScreen | null,
  end: ReturnType<LivePaint['end']>,
  /** What it is kept inside of, drawn since it was seen. */
  inside: Inside = null,
) {
  const shown: StrokeOnScreen | null =
    seen && inside && seen.look.kind === 'tint' && !stroke.erase
      ? { ...seen, within: inside.cover, look: { kind: 'paint' } }
      : seen;
  if (shown) layStrokes(photoId, [shown]);
  const assets = filesOfStroke(stroke);
  const made = byHand(photoId, () =>
    usePhotoStore.getState().edit(photoId, (now, others) => {
      const { width, height } = layerFrame(now as Photo);
      const [first = stroke, ...more] =
        stroke.symmetry?.kind === 'tile'
          ? tiledStrokes(stroke, width, height)
          : [stroke];
      const edit = paintStroke(now, first, { name: 'Paint', others, more });
      return edit && { ...edit, assets };
    }),
  );
  if (!shown) return;
  if (!made) {
    liftStrokes(photoId, [shown]);
    return;
  }
  // The last of it is still being painted.
  void end.then((cover) => {
    // One cut by a selection is read as the photo is drawn with it.
    if (cover && !stroke.within) wetPainted(photoId, cover, stroke.erase);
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
