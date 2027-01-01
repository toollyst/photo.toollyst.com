import { type PaintedPattern, paintPattern, patternPainted } from '@photo/doc';
import {
  holdingLeave,
  layerFrame,
  msg,
  onSettle,
  usePhotoStore,
} from '@photo/editor';
import type { Area, Stroke, StrokeOnScreen } from '@photo/engine';

import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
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
} from '../../../shared/model/tools/strokes';

/** A stroke let go of. */
export type Painted = {
  stroke: Stroke;
  pattern: PaintedPattern;
  /** Where its own repeat begins; null: the pattern goes on through them all. */
  origin: XY | null;
  /** What was selected as it was painted. */
  selected: Area | null;
  /** As it is seen until the photo is drawn with it. */
  shown: StrokeOnScreen;
};

const photoOf = (photoId: string) => usePhotoStore.getState().photos[photoId];

/** Whether there is a pattern to take back; says so when there is none. */
export function canTakeBack(photoId: string): boolean {
  const photo = photoOf(photoId);
  if (photo && patternPainted(photo)) return true;
  say(
    msg('No pattern to take back'),
    msg('This takes back what the same tool painted.'),
  );
  return false;
}

function put(
  photoId: string,
  { stroke, pattern, origin, shown }: Painted,
  inside: Inside,
) {
  const laid = inside ? { ...shown, within: inside.cover } : shown;
  layStrokes(photoId, [laid]);
  const made = byHand(photoId, () =>
    usePhotoStore.getState().edit(photoId, (now, others) =>
      paintPattern(
        now,
        {
          pattern,
          strokes: [stroke],
          within: inside?.area ?? null,
          origin,
        },
        others,
      ),
    ),
  );
  if (!made) liftStrokes(photoId, [laid]);
}

/** What a stroke is kept inside of; undefined, and said, where it is all outside. */
function keptBy(photoId: string, { stroke }: Painted, inside: Inside) {
  const photo = photoOf(photoId);
  if (photo && inside && reaches(stroke, inside.cover, layerFrame(photo))) {
    return inside;
  }
  say(...OUTSIDE);
  return undefined;
}

/** Strokes that wait for what is selected to be drawn, by photo. */
const waiting = new Map<string, Promise<void>>();

onSettle((photoId) => waiting.get(photoId));

/** Puts a stroke on the photo, one undo: at once, or once what is selected is drawn. */
export function paintWith(photoId: string, painted: Painted) {
  const { selected, shown } = painted;
  const before = waiting.get(photoId);
  const inside = selected && insideFor(photoId, selected);
  if (!before && (!inside || 'inside' in inside)) {
    const within = inside && keptBy(photoId, painted, inside.inside);
    if (within !== undefined) put(photoId, painted, within);
    return;
  }
  // One after another, as they were painted.
  comeStrokes(photoId, [shown]);
  const work = holdingLeave('bake', async () => {
    await before;
    const made = await inside;
    cameStrokes(photoId, [shown]);
    const drawn = made && 'inside' in made ? made.inside : made;
    const within = selected ? keptBy(photoId, painted, drawn) : null;
    if (within !== undefined) put(photoId, painted, within);
  })
    .catch((error) => {
      cameStrokes(photoId, [shown]);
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
