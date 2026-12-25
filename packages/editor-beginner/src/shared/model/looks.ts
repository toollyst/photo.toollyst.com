import type { PhotoDocument } from '@photo/doc';
import {
  type Photo,
  pictureWith,
  stepPictureSoon,
  usePhotoStore,
  useProposalStore,
} from '@photo/editor';
import { create } from 'zustand';

/*
 * Looks: what a grid offers (a LUT, a profile), seen on the photo itself
 * while the mouse or the keys are on it, before it is put on. A look is no
 * edit: the photo's layers, its undo, its work and what an agent reads of
 * it stay as they are; only the stage shows another picture.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The photo as it would be, with the files its steps name that it hasn't yet. */
export type LookedAt = Steps & { assets?: Readonly<Record<string, Blob>> };

export type Look = {
  photoId: string;
  /** What is looked at; the same is the same picture. */
  key: string;
  /** The photo with it; null when it is the photo as it is, or can't be shown. */
  make: (photo: Photo) => LookedAt | null | Promise<LookedAt | null>;
};

type Looks = {
  /** Under the mouse or the keys. */
  over: Look | null;
  /** Pressed: it stays until the photo itself shows it. */
  pressed: Look | null;
};

export const useLooks = create<Looks>(() => ({ over: null, pressed: null }));

/** Looks at one; null: at none, and the photo is as it is. */
export const lookOver = (look: Look | null) => {
  if (useLooks.getState().over?.key !== look?.key) {
    useLooks.setState({ over: look });
  }
};

/** Frames the stage takes to show a picture that was just made. */
const SHOWN_IN = 3;

/**
 * What was pressed stands on the stage while `put` works (the file is read,
 * the photo is drawn), so the photo never goes back to what it was between
 * the two. Another pressed meanwhile takes its place.
 */
export async function pressLook(look: Look, put: () => Promise<unknown>) {
  useLooks.setState({ pressed: look });
  const mine = () => useLooks.getState().pressed === look;
  try {
    await put();
    const photo = usePhotoStore.getState().photos[look.photoId];
    if (!mine() || !photo) return;
    const last = photo.steps.at(-1)?.id ?? 'source';
    (await stepPictureSoon(look.photoId, last))?.close();
    for (let i = 0; i < SHOWN_IN; i++) {
      await new Promise((next) => requestAnimationFrame(next));
    }
  } finally {
    if (mine()) useLooks.setState({ pressed: null });
  }
}

/** Nothing of a photo is looked at any more; what was pressed stays until it shows. */
export const endLooks = (photoId: string) =>
  useLooks.setState(({ over }) =>
    over?.photoId === photoId ? { over: null } : {},
  );

/** How often one is asked for again while the photo is calculated in between. */
const TRIES = 40;
const AGAIN_MS = 50;

const pause = (ms: number) => new Promise((next) => setTimeout(next, ms));

/**
 * Draws what is looked at of a photo, one at a time: those passed over
 * meanwhile aren't drawn, only the last. `show` gets each picture (its to
 * close), and null the moment nothing is looked at. While an agent proposes
 * something, that is what shows. Returns the stop.
 */
export function watchLooks(
  photoId: string,
  show: (picture: ImageBitmap | null, key: string | null) => void,
): () => void {
  /** What shows: of which layers. */
  let drawn: (Steps & { key: string }) | null = null;
  let busy = false;
  let stopped = false;

  const wanted = (): Look | null => {
    if (stopped || photoId in useProposalStore.getState().proposals) {
      return null;
    }
    const { over, pressed } = useLooks.getState();
    const look = over ?? pressed;
    return look?.photoId === photoId ? look : null;
  };
  const isDrawn = (look: Look, photo: Photo) =>
    drawn?.key === look.key &&
    // Pressed, its own edit is what changed the photo: the picture is the same.
    (useLooks.getState().pressed?.key === look.key ||
      (drawn.steps === photo.steps && drawn.groups === photo.groups));

  const drawNext = async () => {
    if (busy) return;
    busy = true;
    let tries = 0;
    try {
      for (let look = wanted(); look; look = wanted()) {
        const photo = usePhotoStore.getState().photos[photoId];
        if (!photo || isDrawn(look, photo)) return;
        const { key } = look;
        const { steps, groups } = photo;
        let picture: ImageBitmap | null = null;
        try {
          const made = await look.make(photo);
          if (wanted()?.key !== key) continue;
          picture =
            made && (await pictureWith(photoId, made, { assets: made.assets }));
        } catch {
          // The photo was calculated in between: once more, for a while.
          tries += 1;
          if (tries < TRIES) {
            await pause(AGAIN_MS);
            continue;
          }
        }
        tries = 0;
        if (!wanted()) {
          picture?.close();
          return;
        }
        drawn = { key, steps, groups };
        show(picture, picture && key);
      }
    } finally {
      busy = false;
    }
  };

  const changed = () => {
    if (!wanted() && drawn) {
      drawn = null;
      show(null, null);
    }
    void drawNext();
  };
  const stops = [
    useLooks.subscribe(changed),
    useProposalStore.subscribe(changed),
    usePhotoStore.subscribe((state, before) => {
      if (state.photos[photoId] !== before.photos[photoId]) changed();
    }),
  ];
  changed();
  return () => {
    stopped = true;
    for (const stop of stops) stop();
  };
}
