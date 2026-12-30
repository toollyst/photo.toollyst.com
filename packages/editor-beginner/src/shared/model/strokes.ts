import {
  type Photo,
  type StageImage,
  stepIsOf,
  usePhotoStore,
  useShownPixels,
} from '@photo/editor';
import type {
  BoxesOnScreen,
  Rect,
  SceneOnScreen,
  StrokeOnScreen,
} from '@photo/engine';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';

/*
 * What a hand painted on a photo that the photo isn't drawn with yet. The
 * stage keeps the picture it showed and only what was painted is laid on
 * it, so nothing goes back to what it was and nothing blurs while the photo
 * is drawn; its own picture, at full size, then takes the place of both at
 * once. Undo, or an edit that is no stroke, lets go of it.
 */

type Painted = {
  /** On the photo, the first first: until it is drawn with them. */
  laid: readonly (StrokeOnScreen | BoxesOnScreen)[];
  /** No longer the hand's, and not on the photo yet. */
  coming: readonly StrokeOnScreen[];
  /** Under the hand. */
  live: StrokeOnScreen | null;
  /** The photo was bent since (`bending.ts`): what a hand bent stands over it until it is drawn so. */
  bent: boolean;
};

const NOTHING: Painted = { laid: [], coming: [], live: null, bent: false };

export const useStrokes = create<Readonly<Record<string, Painted | undefined>>>(
  () => ({}),
);

const change = (photoId: string, how: (now: Painted) => Partial<Painted>) =>
  useStrokes.setState((all) => {
    const now = all[photoId] ?? NOTHING;
    const next = { ...now, ...how(now) };
    const none =
      !next.laid.length && !next.coming.length && !next.live && !next.bent;
    return { [photoId]: none ? undefined : next };
  });

/** Tells where a photo is on the screen now, as what is painted on it is placed; by photo. */
const places = new Map<string, () => PaintedView | null>();
export type PaintedView = SceneOnScreen['view'];

/** The stage says where its photo is. */
export function placeStrokes(photoId: string, where: () => PaintedView | null) {
  places.set(photoId, where);
  return () => {
    if (places.get(photoId) === where) places.delete(photoId);
  };
}

/** Where a photo is on the stage now; null when it isn't. */
export const strokesPlaced = (photoId: string) =>
  places.get(photoId)?.() ?? null;

/** What the stage shows of a photo, with what is laid on it, in a part of it (0–1); by photo. */
const seen = new Map<string, (part: Rect) => ImageBitmap | null>();

/** The stage says what it shows of its photo. */
export function showStrokes(
  photoId: string,
  what: (part: Rect) => ImageBitmap | null,
) {
  seen.set(photoId, what);
  return () => {
    if (seen.get(photoId) === what) seen.delete(photoId);
  };
}

/** What shows of a photo now, in a part of it: new pixels, the caller's. */
export const shownPart = (photoId: string, part: Rect) =>
  seen.get(photoId)?.(part) ?? null;

/** The stroke under the hand; null once it is let go of. */
export const paintLive = (photoId: string, live: StrokeOnScreen | null) =>
  change(photoId, () => ({ live }));

/** Laid on what the stage shows until the photo is drawn with them: before the edit that puts them there. */
export const layStrokes = (
  photoId: string,
  strokes: Painted['laid'],
  /** In place of these. */
  instead: Painted['laid'] = [],
) =>
  change(photoId, ({ laid }) => ({
    laid: [...laid.filter((each) => !instead.includes(each)), ...strokes],
  }));

/** The edit wasn't made, or its picture is there. */
export const liftStrokes = (photoId: string, strokes?: Painted['laid']) =>
  change(photoId, ({ laid, bent }) => ({
    laid: strokes ? laid.filter((each) => !strokes.includes(each)) : [],
    bent: !!strokes && bent,
  }));

/** The photo is about to be bent as the stage shows it: that stays until it is drawn so. */
export const layBend = (photoId: string) =>
  change(photoId, () => ({ bent: true }));

/** Taken out of the hand and on their way to the photo. */
export const comeStrokes = (
  photoId: string,
  strokes: readonly StrokeOnScreen[],
) => change(photoId, ({ coming }) => ({ coming: [...coming, ...strokes] }));

export const cameStrokes = (
  photoId: string,
  strokes: readonly StrokeOnScreen[],
) =>
  change(photoId, ({ coming }) => ({
    coming: coming.filter((each) => !strokes.includes(each)),
  }));

/** How many edits of what a hand paints are on their way, by photo. */
const own = new Map<string, number>();

/** Makes an edit of what was painted: any other lets go of what is laid. */
export function byHand<R>(photoId: string, make: () => R): R {
  own.set(photoId, (own.get(photoId) ?? 0) + 1);
  const over = () => {
    const left = (own.get(photoId) ?? 1) - 1;
    if (left) own.set(photoId, left);
    else own.delete(photoId);
  };
  let made: R;
  try {
    made = make();
  } catch (error) {
    over();
    throw error;
  }
  if (made instanceof Promise) made.finally(over).catch(() => {});
  else over();
  return made;
}

usePhotoStore.subscribe(({ photos }, { photos: before }) => {
  if (photos === before) return;
  for (const id of Object.keys(useStrokes.getState())) {
    const [now, was] = [photos[id], before[id]];
    if (!now) useStrokes.setState({ [id]: undefined });
    else if (
      was &&
      !own.has(id) &&
      (now.steps !== was.steps || now.groups !== was.groups)
    ) {
      liftStrokes(id);
    }
  }
});

/** Whether a stage picture is the photo's own as it is now, whole. */
function isDrawn(photo: Photo, image: StageImage, computing: boolean) {
  if (!computing) return true;
  const last = photo.steps.at(-1)?.id;
  const { frame } = image;
  if (!last || !frame) return false;
  return (
    !frame.preview && frame.key === last && stepIsOf(photo.id, photo, last)
  );
}

/** Whether two are one picture of the stage. */
const same = (a: StageImage, b: StageImage) =>
  a === b ||
  (a.url === b.url &&
    a.width === b.width &&
    a.height === b.height &&
    a.frame?.key === b.frame?.key &&
    a.frame?.version === b.frame?.version &&
    a.frame?.preview === b.frame?.preview);

/**
 * What the stage shows of a photo while strokes are laid on it: the picture
 * it showed before them, until the photo's own with them all is drawn at
 * its full size. `onFrame` is the stage's (`ImageStage`).
 */
export function useStrokesStage(
  photo: Photo,
  image: StageImage,
): { image: StageImage; held: boolean; onFrame: (version: string) => void } {
  const photoId = photo.id;
  const laid = useStrokes((s) => {
    const now = s[photoId];
    return !!now && (now.laid.length > 0 || now.bent);
  });
  const computing = usePhotoStore((s) => !!s.computing[photoId]);
  const drawn = isDrawn(photo, image, computing);
  const held = laid && !drawn;
  const [kept, setKept] = useState({ photoId, image });
  if (kept.photoId !== photoId || (!held && !same(kept.image, image))) {
    setKept({ photoId, image });
  }
  const shown = held && kept.photoId === photoId ? kept.image : image;

  const now = useRef({ laid, drawn, version: image.frame?.version });
  useLayoutEffect(() => {
    const version = image.frame?.version;
    now.current = { laid, drawn, version };
    if (!laid || !drawn) return;
    // Its picture is on the stage already, or it is a file.
    const on = useShownPixels.getState()[photoId]?.version;
    if (!version || on === version) liftStrokes(photoId);
  }, [photoId, laid, drawn, image]);
  const onFrame = useCallback(
    (version: string) => {
      const { current } = now;
      if (current.laid && current.drawn && version === current.version) {
        liftStrokes(photoId);
      }
    },
    [photoId],
  );
  return { image: shown, held, onFrame };
}
