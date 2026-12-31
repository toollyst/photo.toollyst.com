import { paintedAllOver, paintedOn, paintShowsPlain } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureWithSoon,
  usePhotoStore,
} from '@photo/editor';
import { type Stroke, stableStringify } from '@photo/engine';

import { useStrokes } from '../../../shared/model/tools/strokes';

/*
 * The photo painted all over as the brush in hand paints, drawn before the
 * first stroke and kept until another is needed: what a stroke shows, as
 * much as it covers, where its paint alone isn't what the photo will have
 * (`paint.ts` of the document). One a photo.
 */

type Kept = {
  key: string;
  /** What the photo was as it was drawn. */
  steps: Photo['steps'];
  groups: Photo['groups'];
  picture: ImageBitmap | null;
  coming: AbortController | null;
};

const kept = new Map<string, Kept>();
/** What it is told of once one is there. */
const heard = new Set<(photoId: string) => void>();

/** Photos no larger than this on their long side on the screen are drawn at the preview's size. */
const PREVIEW = 2048;

const keyOf = (
  { erase, color, brush: { ...brush } = {} }: Stroke,
  full: boolean,
) => {
  const { blend, purity, pattern, patternColor } = brush;
  const { patternBackground, patternSize, patternAngle } = brush;
  return stableStringify([
    full,
    erase,
    erase ? null : color,
    erase ? null : [blend, purity, pattern, patternColor],
    erase ? null : [patternBackground, patternSize, patternAngle],
  ]);
};

/** Whether all that is another in the photo is what a brush painted since, which the same paint over it hides. */
function onlyPainted(photo: Photo, { steps, groups }: Kept, stroke: Stroke) {
  if (photo.groups !== groups || photo.steps.length !== steps.length) {
    return false;
  }
  if ((stroke.brush?.blend ?? 'normal') !== 'normal' && !stroke.erase) {
    return photo.steps === steps;
  }
  const on = paintedOn(photo)?.id;
  return photo.steps.every((step, i) => {
    const was = steps[i];
    if (step === was) return true;
    if (step.id !== on || was.id !== on) return false;
    const { strokes: _now, ...now } = step.values;
    const { strokes: _was, ...before } = was.values;
    return (
      step.enabled === was.enabled &&
      stableStringify(now) === stableStringify(before)
    );
  });
}

/**
 * The photo painted all over as a stroke paints, when a stroke of it doesn't
 * show plainly: null while it is drawn, and undefined when none is needed.
 */
export function allOver(
  photoId: string,
  stroke: Stroke,
  side: number,
): ImageBitmap | null | undefined {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo || paintShowsPlain(photo, stroke)) return undefined;
  const frame = layerFrame(photo);
  const document = paintedAllOver(photo, stroke, frame);
  if (!document) return undefined;
  const full = side > PREVIEW && Math.max(frame.width, frame.height) > PREVIEW;
  const key = keyOf(stroke, full);
  const there = kept.get(photoId);
  if (there?.key === key && onlyPainted(photo, there, stroke)) {
    return there.picture;
  }
  forgetAllOver(photoId);
  const coming = new AbortController();
  const now: Kept = {
    key,
    steps: photo.steps,
    groups: photo.groups,
    picture: null,
    coming,
  };
  kept.set(photoId, now);
  const wanted = () => kept.get(photoId) === now;
  pictureWithSoon(photoId, () => document, wanted, {
    full,
    signal: coming.signal,
  }).then(
    (picture) => {
      now.coming = null;
      now.picture = picture;
      if (picture) for (const each of heard) each(photoId);
    },
    (error) => {
      // The stroke shows as its paint alone until it is on the photo.
      if (wanted()) console.warn(error);
    },
  );
  return null;
}

export function forgetAllOver(photoId: string) {
  const now = kept.get(photoId);
  if (!now) return;
  kept.delete(photoId);
  now.coming?.abort();
  const { picture } = now;
  // One that a stroke not on the photo yet still shows is let go of with it.
  const shows = useStrokes
    .getState()
    [photoId]?.laid.some(
      (each) =>
        'look' in each &&
        each.look.kind === 'picture' &&
        each.look.picture === picture,
    );
  if (!shows) picture?.close();
}

export function onAllOver(listener: (photoId: string) => void) {
  heard.add(listener);
  return () => {
    heard.delete(listener);
  };
}
