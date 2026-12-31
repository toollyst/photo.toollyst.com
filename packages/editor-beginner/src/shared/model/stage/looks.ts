import {
  NotKept,
  type PhotoDocument,
  pictureWithout,
  type Reset,
  type Step,
} from '@photo/doc';
import {
  type Hold,
  layerFrame,
  type Photo,
  pictureWith,
  pictureWithPart,
  type StageImage,
  stepPictureSoon,
  usePhotoStore,
  useProposalStore,
  useStageView,
} from '@photo/editor';
import {
  fitSide,
  type PartPicture,
  previewScaleOf,
  type Rect,
  scaledCopy,
  stableStringify,
} from '@photo/engine';
import { useLayoutEffect } from 'react';
import { create } from 'zustand';

import { type Soft, softIn } from '../soft-because';

/*
 * Looks: what a grid offers (a LUT, a profile), seen on the photo itself
 * while the mouse or the keys are on it, before it is put on; and the photo
 * without a value, a group or a color, for as long as its name is held
 * down. A look is no edit: the photo's layers, its undo, its work and what
 * an agent reads of it stay as they are; only the stage shows another
 * picture.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The photo as it would be, with the files its steps name that it hasn't yet. */
export type LookedAt = Steps & { assets?: Readonly<Record<string, Blob>> };

export type Look = {
  photoId: string;
  /** What is looked at; the same is the same picture. */
  key: string;
  /** Seen in the photo's own pixels at 100 % and over, as what is held is. */
  near?: boolean;
  /** The photo with it; null when it is the photo as it is, or can't be shown; the layer whose model would have to look again, when that is why. */
  make: (
    photo: Photo,
  ) => LookedAt | { model: Step } | null | Promise<LookedAt | null>;
};

/** Something held down, and what is seen meanwhile. */
type Held = {
  photoId: string;
  /** The photo without it; null: the photo as it was before (`before.ts`). */
  look: Look | null;
  /** What is held, in the reader's words. */
  name: string;
  /** Held long enough to be seen; before that it is got ready. */
  shown: boolean;
};

type Looks = {
  /** Under the mouse or the keys. */
  over: Look | null;
  /** Pressed: it stays until the photo itself shows it. */
  pressed: Look | null;
  held: Held | null;
};

export const useLooks = create<Looks>(() => ({
  over: null,
  pressed: null,
  held: null,
}));

/** Looks at one; null: at none, and the photo is as it is. */
export const lookOver = (look: Look | null) => {
  if (useLooks.getState().over?.key !== look?.key) {
    useLooks.setState({ over: look });
  }
};

/** Something held down on a photo (`useHold`): `look`, or null the photo as it was before. */
export function holdLook(
  photoId: string,
  look: Look | null,
  name: string,
): Hold {
  const mine: Held = { photoId, look, name, shown: false };
  const isMine = () => useLooks.getState().held?.look === look;
  return {
    ready: () => useLooks.setState({ held: mine }),
    show: () => useLooks.setState({ held: { ...mine, shown: true } }),
    end: () => {
      if (useLooks.getState().held && isMine()) {
        useLooks.setState({ held: null });
      }
    },
  };
}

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

/** What became of a look. */
export type Looked = {
  look: Look;
  /** What the stage shows for it; null when that is the photo as it is. */
  image: StageImage | null;
  /** Why it isn't shown: a model would have to look again, or its answer isn't kept, or this device couldn't draw it. */
  why?: { model: Step } | 'unkept' | 'failed';
  /** Why it isn't in the photo's own pixels, at 100 % and over. */
  soft?: Soft | null;
};

/** What the stage shows in place of each photo, and why it doesn't. */
const useLookedAt = create<Readonly<Record<string, Looked | null>>>(() => ({}));

/** How often one is asked for again while the photo is calculated in between. */
const TRIES = 40;
const AGAIN_MS = 50;

const pause = (ms: number) => new Promise((next) => setTimeout(next, ms));

/** Pixels a stage may still draw from, let go of once it draws others. */
const LET_GO_MS = 1000;

/** The photo's own part of the stage at 100 % and over, where a smaller copy would show; null elsewhere. */
function seenOf({ id, source }: Photo): Rect | null {
  const seen = useStageView.getState().seen[id];
  return seen && previewScaleOf(source) < 1 ? seen : null;
}

const sameSeen = (a: Rect | null, b: Rect | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height);

/** Pictures given to the stage, each its own number. */
let pictures = 0;

/** The stage's picture of all of it, scaled down as the photo's own frames are. */
function wholePicture(bitmap: ImageBitmap): StageImage {
  return {
    width: bitmap.width,
    height: bitmap.height,
    picture: {
      key: 'look',
      version: String(++pictures),
      at: async (side) => {
        const { width, height } = fitSide(bitmap, side);
        return width === bitmap.width
          ? { bitmap, kept: true }
          : { bitmap: scaledCopy(bitmap, width, height) };
      },
    },
  };
}

const partPicture = (part: PartPicture): StageImage => ({
  ...part.whole,
  picture: { key: 'look', version: String(++pictures), part },
});

/** A look drawn, of which photo, and its pixels. */
type Drawn = Steps & {
  looked: Looked;
  seen: Rect | null;
  close: () => void;
};

/** Draws one. Held, it is made of what models said before, in the photo's own pixels where that can be. */
async function draw(
  look: Look,
  photo: Photo,
  held: boolean,
  signal: AbortSignal,
): Promise<Drawn> {
  const { id: photoId, steps, groups } = photo;
  const seen = held || look.near ? seenOf(photo) : null;
  const all = { steps, groups, seen, close: () => {} };
  const made = await look.make(photo);
  if (!made) return { ...all, looked: { look, image: null } };
  if ('model' in made) {
    return { ...all, looked: { look, image: null, why: made } };
  }
  const asked = { assets: made.assets, keptOnly: held, signal };
  const part = seen && (await pictureWithPart(photoId, made, seen, asked));
  if (part) {
    const image = partPicture(part);
    return {
      ...all,
      looked: { look, image },
      close: () => part.picture.close(),
    };
  }
  const bitmap = await pictureWith(photoId, made, asked);
  return {
    ...all,
    looked: {
      look,
      image: wholePicture(bitmap),
      ...(seen ? { soft: softIn(photo, made) } : {}),
    },
    close: () => bitmap.close(),
  };
}

/**
 * Draws what is looked at of a photo, one at a time: those passed over
 * meanwhile aren't drawn, only the last. `show` gets what became of each,
 * and null the moment nothing is looked at; the last stays drawn, so the
 * same again is there at once. One held stops as it is let go. While an
 * agent proposes something, that is what shows. Returns the stop.
 */
export function watchLooks(
  photoId: string,
  show: (looked: Looked | null) => void,
): () => void {
  let drawn: Drawn | null = null;
  /** It is what the stage was given. */
  let shows = false;
  let current: { key: string; held: boolean; stop: AbortController } | null =
    null;
  let busy = false;
  let stopped = false;

  const wanted = (): Look | null => {
    if (stopped || photoId in useProposalStore.getState().proposals) {
      return null;
    }
    const { over, pressed, held } = useLooks.getState();
    const look = held?.photoId === photoId ? held.look : (over ?? pressed);
    return look?.photoId === photoId ? look : null;
  };
  const isHeld = (look: Look) => useLooks.getState().held?.look === look;
  const isDrawn = (look: Look, photo: Photo) =>
    drawn?.looked.look.key === look.key &&
    // Pressed, its own edit is what changed the photo: the picture is the same.
    (useLooks.getState().pressed?.key === look.key ||
      (drawn.steps === photo.steps &&
        drawn.groups === photo.groups &&
        sameSeen(
          drawn.seen,
          isHeld(look) || look.near ? seenOf(photo) : null,
        )));
  const put = (next: Drawn) => {
    if (drawn && drawn !== next) setTimeout(drawn.close, LET_GO_MS);
    drawn = next;
    shows = true;
    show(next.looked);
  };

  const drawNext = async () => {
    if (busy) return;
    busy = true;
    let tries = 0;
    try {
      for (let look = wanted(); look; look = wanted()) {
        const photo = usePhotoStore.getState().photos[photoId];
        if (!photo) return;
        if (drawn && isDrawn(look, photo)) {
          if (!shows) put(drawn);
          return;
        }
        const { key } = look;
        const held = isHeld(look);
        const stop = new AbortController();
        current = { key, held, stop };
        try {
          const next = await draw(look, photo, held, stop.signal);
          tries = 0;
          if (!wanted()) {
            next.close();
            return;
          }
          put(next);
        } catch (error) {
          if (wanted()?.key !== key) continue;
          const why = error instanceof NotKept ? 'unkept' : 'failed';
          // The photo was calculated in between: once more, for a while.
          tries += 1;
          if (why === 'failed' && tries < TRIES) {
            await pause(AGAIN_MS);
            continue;
          }
          tries = 0;
          const { steps, groups } = photo;
          put({
            looked: { look, image: null, why },
            steps,
            groups,
            seen: held || look.near ? seenOf(photo) : null,
            close: () => {},
          });
        }
      }
    } finally {
      current = null;
      busy = false;
    }
  };

  const changed = () => {
    const look = wanted();
    // One let go of isn't drawn to its end; one of a grid is, while another
    // of it is looked at: something shows as the mouse goes over them.
    if (current && look?.key !== current.key && (current.held || !look)) {
      current.stop.abort();
    }
    if (!look && shows) {
      shows = false;
      show(null);
    }
    void drawNext();
  };
  const stops = [
    useLooks.subscribe(changed),
    useProposalStore.subscribe(changed),
    usePhotoStore.subscribe((state, before) => {
      if (state.photos[photoId] !== before.photos[photoId]) changed();
    }),
    // Zoomed or moved while it is held: another part of it is seen.
    useStageView.subscribe((state, before) => {
      if (state.seen[photoId] !== before.seen[photoId]) changed();
    }),
  ];
  changed();
  return () => {
    stopped = true;
    for (const stop of stops) stop();
    current?.stop.abort();
    if (drawn) setTimeout(drawn.close, LET_GO_MS);
    drawn = null;
  };
}

/** For a photo's stage: what is looked at of it is drawn as long as it is there. */
export function useWatchedLooks(photoId: string) {
  useLayoutEffect(() => {
    const stop = watchLooks(photoId, (looked) =>
      useLookedAt.setState({ [photoId]: looked }),
    );
    return () => {
      stop();
      useLookedAt.setState({ [photoId]: null });
      // Another photo is shown: back on this one, nothing is looked at.
      endLooks(photoId);
    };
  }, [photoId]);
}

/** What the stage shows in place of a photo; null: it. */
export const useLooked = (photoId: string): Looked | null =>
  useLookedAt((s) => s[photoId]) ?? null;

/** What is held down on a photo. */
export const useHeldLook = (photoId: string): Held | null =>
  useLooks((s) => (s.held?.photoId === photoId ? s.held : null));

/** The photo without what a reset puts back: what holding its name shows. */
export function holdWithout(
  photoId: string,
  reset: Reset | null,
  name: string,
): Hold | null {
  const now = usePhotoStore.getState().photos[photoId];
  if (!now || !reset) return null;
  const make = (photo: Photo) =>
    pictureWithout(photo, reset, {
      source: { width: photo.source.width, height: photo.source.height },
      frame: layerFrame(photo),
    });
  const without = make(now);
  // It is where it starts: the picture is the same, and a press a press.
  if (!without) return null;
  const look: Look = {
    photoId,
    key: `without ${stableStringify(reset)}`,
    make(photo) {
      const made = make(photo);
      return made && 'document' in made ? made.document : made;
    },
  };
  return holdLook(photoId, look, name);
}
