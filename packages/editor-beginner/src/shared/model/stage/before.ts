import {
  type HistoryState,
  jobsOf,
  type NoState,
  NotKept,
  type PhotoDocument,
  statePicture,
  zoneSpans,
} from '@photo/doc';
import {
  inputAt,
  type Photo,
  pictureWith,
  pictureWithSoon,
  type StageImage,
  type StagePicture,
  usePhotoStore,
} from '@photo/editor';
import {
  fitSide,
  hashString,
  previewScaleOf,
  type Size,
  scaledCopy,
  stableStringify,
} from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import {
  cameWith,
  layersAt,
  type Moment,
  momentKey,
  useMoment,
} from './moments';

/*
 * The picture a photo is compared with: the photo as it was at a moment, on
 * the canvas as it is now (`statePicture`). As it was opened that is most
 * often a picture the engine has already, the photo's own under its layers;
 * another is drawn once, to its end however short the press that asked for
 * it, and kept until another moment, another crop or another photo asks for
 * a different one. Setting a value of the photo as it is now draws nothing
 * of it again.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Why there is no picture of a moment. */
export type NoBefore =
  | NoState
  /** Only a model could draw it: what it drew isn't kept. */
  | 'unkept'
  /** This device couldn't. */
  | 'failed';

/** Where the picture comes from. */
type Plan =
  /** The photo's own after its first `count` steps, which the engine has. */
  | { count: number }
  /** Drawn, by what it is of. */
  | { key: string; document: Steps }
  | { why: NoState };

type Asked = {
  photoId: string;
  canvas: Photo['steps'];
  from: HistoryState;
  opened: HistoryState;
  plan: Plan;
};
/** The last one worked out: while what it was made from stays, so does it. */
let last: Asked | null = null;

function planOf(photo: Photo, from: HistoryState): Plan {
  const opened = cameWith(photo);
  const [start, end] = zoneSpans(photo).canvas;
  const canvas = photo.steps.slice(start, end);
  if (
    last?.photoId === photo.id &&
    last.from === from &&
    last.opened === opened &&
    last.canvas.length === canvas.length &&
    last.canvas.every((step, i) => step === canvas[i])
  ) {
    return last.plan;
  }
  const { width, height } = photo.source;
  const state = statePicture(photo, from, {
    source: { width, height },
    use: 'compare',
    opened,
  });
  const plan = 'why' in state ? state : planned(photo, state.document);
  last = { photoId: photo.id, canvas, from, opened, plan };
  return plan;
}

function planned(photo: Photo, document: Steps): Plan {
  const { steps } = document;
  if (steps.every((step, i) => step === photo.steps[i])) {
    return { count: steps.length };
  }
  const jobs = jobsOf({ ...photo, ...document });
  return { key: `${photo.id} ${hashString(stableStringify(jobs))}`, document };
}

type State = {
  /** The one kept. */
  kept: { photoId: string; key: string; picture: StagePicture } | null;
  /** The one that couldn't be drawn. */
  failed: { key: string; why: NoBefore } | null;
};

export const useBefores = create<State>(() => ({ kept: null, failed: null }));

/** Lets go of a picture's pixels, once nothing draws from them any more. */
const LET_GO_MS = 1000;
let letGo = () => {};

/** Keeps one, in place of the one before it. */
function keep(
  photoId: string,
  key: string,
  document: Steps,
  copy: ImageBitmap,
) {
  const source = usePhotoStore.getState().photos[photoId]?.source;
  const whole = !source || previewScaleOf(source) >= 1;
  const isKept = () => useBefores.getState().kept?.key === key;
  let full: Promise<ImageBitmap> | null = null;
  const inFull = async () => {
    const picture = await pictureWithSoon(photoId, () => document, isKept, {
      keptOnly: true,
      full: true,
    });
    if (!picture) throw new Error('No one waits for it.');
    return picture;
  };
  const at = async (side: number) => {
    if (!whole && side > Math.max(copy.width, copy.height)) {
      full ??= inFull();
      full.catch(() => {
        full = null;
      });
      return { bitmap: await full, kept: true };
    }
    const { width, height } = fitSide(copy, side);
    return width === copy.width
      ? { bitmap: copy, kept: true }
      : { bitmap: scaledCopy(copy, width, height) };
  };
  const before = letGo;
  letGo = () => {
    copy.close();
    full?.then(
      (picture) => picture.close(),
      () => {},
    );
  };
  useBefores.setState({
    kept: { photoId, key, picture: { key: `before ${key}`, version: key, at } },
  });
  setTimeout(before, LET_GO_MS);
}

/** The one on its way. */
let drawing: { key: string; stop: AbortController } | null = null;
/** How often it is tried again while the photo stands still. */
const TRIES = 5;

/** The photo is calculated: nothing of it waits for the engine. */
const calculated = (photoId: string) =>
  new Promise<void>((resolve) => {
    const busy = () => !!usePhotoStore.getState().computing[photoId];
    const wait = () => {
      const stop = usePhotoStore.subscribe(() => {
        if (busy()) return;
        stop();
        resolve();
      });
    };
    // A moment later: an edit just made starts its calculation yet.
    setTimeout(() => (busy() ? wait() : resolve()), 50);
  });

/** Draws one, unless it is kept or on its way: one at a time, the last asked for. */
function draw(photoId: string, key: string, document: Steps) {
  if (useBefores.getState().kept?.key === key || drawing?.key === key) return;
  drawing?.stop.abort();
  const mine = { key, stop: new AbortController() };
  drawing = mine;
  useBefores.setState({ failed: null });
  void (async () => {
    for (let tries = 0; drawing === mine; ) {
      try {
        const copy = await pictureWith(photoId, document, {
          keptOnly: true,
          signal: mine.stop.signal,
        });
        if (drawing === mine) keep(photoId, key, document, copy);
        else copy.close();
        break;
      } catch (error) {
        if (drawing !== mine || !usePhotoStore.getState().photos[photoId]) {
          break;
        }
        // The photo was calculated in between: that goes first.
        const busy = !!usePhotoStore.getState().computing[photoId];
        tries = busy ? 0 : tries + 1;
        const why = error instanceof NotKept ? 'unkept' : 'failed';
        if (why === 'unkept' || tries > TRIES) {
          useBefores.setState({ failed: { key, why } });
          break;
        }
        await calculated(photoId);
      }
    }
    if (drawing === mine) drawing = null;
  })();
}

usePhotoStore.subscribe(({ photos }, before) => {
  if (photos === before.photos) return;
  const { kept } = useBefores.getState();
  if (!kept || photos[kept.photoId]) return;
  useBefores.setState({ kept: null });
  setTimeout(letGo, LET_GO_MS);
  letGo = () => {};
});

/** The photo as it was, for the stage. */
export type Before = {
  moment: Moment;
  /** What the stage shows for it; while it is drawn, what stands in its place. */
  image: StageImage;
  /** Whether that is it. */
  there: boolean;
  /** Why there is none. */
  why: NoBefore | null;
};

/** What a photo is compared with, drawn from when `on`; `size`: the photo's as it is now, which it is too. */
export function useBefore(
  photo: Photo,
  on: boolean,
  size: Size,
): Before | null {
  const { id: photoId } = photo;
  const moment = useMoment('compare', photoId);
  const from = usePhotoStore((s) => (on ? layersAt(photoId, moment, s) : null));
  const results = usePhotoStore((s) => (on ? s.results[photoId] : undefined));
  const { kept, failed } = useBefores();
  const plan = on ? planOf(photo, from ?? null) : null;
  const drawn = plan && 'key' in plan ? plan : null;
  useEffect(() => {
    if (drawn) draw(photoId, drawn.key, drawn.document);
  }, [photoId, drawn]);
  if (!plan) return null;
  const { width, height } = size;
  if ('count' in plan) {
    const { key, version, preview, thumbUrl } = inputAt(
      photo,
      results,
      plan.count,
    );
    const frame = { photoId, key, version, preview, beside: true };
    return {
      moment,
      image: { width, height, thumbUrl, frame },
      there: true,
      why: null,
    };
  }
  const { thumbUrl } = photo.source;
  const why = 'why' in plan ? plan.why : null;
  const key = 'key' in plan ? plan.key : `${photoId} ${momentKey(moment)}`;
  const there = kept?.key === key;
  const picture: StagePicture = there
    ? kept.picture
    : { key: `before ${key}`, version: 'coming' };
  return {
    moment,
    image: { width, height, thumbUrl, picture },
    there,
    why: why ?? (failed?.key === key ? failed.why : null),
  };
}
