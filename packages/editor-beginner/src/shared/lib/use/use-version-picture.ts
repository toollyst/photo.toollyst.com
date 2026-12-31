import { jobsOf, NotKept, type PhotoDocument } from '@photo/doc';
import { openSheetPictures, type Photo, pictureWithSoon } from '@photo/editor';
import {
  fitSide,
  hashString,
  scaledCopy,
  stableStringify,
} from '@photo/engine';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

/*
 * The picture of a photo as another document of it has it (a layer comp, a
 * row of its sheet, a saved selection in white), small, for a list or
 * beside it: drawn as the photo rests, one at a time, and again only when
 * that is another picture.
 */

/** How long a photo rests before its versions are looked at again, in ms. */
const REST_MS = 250;

export type Shown = {
  id: string;
  /** The photo's document for it; null when there is none. */
  make: (photo: Photo) => PhotoDocument | null;
  /** Looked at alone: a model may be asked for it. In a list none is. */
  alone?: boolean;
};

/** One at a time, whoever asks. */
let line: Promise<unknown> = Promise.resolve();

export type VersionPicture = {
  picture: ImageBitmap | null;
  /** Another is on its way. */
  coming: boolean;
  /** Why there is none: a model would have to look again, or what this device or the file said. */
  why: 'unkept' | string | null;
};

const NONE: VersionPicture = { picture: null, coming: true, why: null };

/** The picture of a version, `side` px on its longer side at most; the one before stays until it is there. */
export function useVersionPicture(
  photo: Photo,
  version: Shown | null,
  side: number,
): VersionPicture {
  const id = version?.id;
  const [shown, setShown] = useState<VersionPicture & { of: string | null }>({
    ...NONE,
    of: null,
  });
  const now = useRef(shown);
  const put = (next: typeof shown) => {
    const { picture } = now.current;
    now.current = next;
    setShown(next);
    // Once nothing draws from it any more.
    if (picture && picture !== next.picture) {
      setTimeout(() => picture.close(), 1000);
    }
  };
  /** Which one is there, by what it is made of. */
  const drawn = useRef('');
  const draw = useEffectEvent(async (isLive: () => boolean) => {
    const document = version?.make(photo);
    if (!document || !id) return;
    const name = `${side} ${hashString(stableStringify(jobsOf(document)))}`;
    if (drawn.current === name) return put({ ...now.current, coming: false });
    const close = await openSheetPictures(document.steps);
    try {
      const made = await pictureWithSoon(photo.id, () => document, isLive, {
        keptOnly: !version?.alone,
      });
      if (!made) return;
      const { width, height } = fitSide(made, side);
      const picture =
        width === made.width ? made : scaledCopy(made, width, height);
      if (picture !== made) made.close();
      if (!isLive()) return picture.close();
      drawn.current = name;
      put({ of: id, picture, coming: false, why: null });
    } finally {
      close();
    }
  });
  const fail = useEffectEvent((error: unknown) =>
    put({
      of: id ?? null,
      picture: null,
      coming: false,
      why:
        error instanceof NotKept
          ? 'unkept'
          : error instanceof Error
            ? error.message
            : String(error),
    }),
  );
  const wait = useEffectEvent(() => {
    if (!now.current.coming) put({ ...now.current, coming: true });
  });
  // The photo itself: what a version of it is may be another with any edit.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what `draw` reads
  useEffect(() => {
    let live = true;
    const isLive = () => live;
    wait();
    const timer = setTimeout(() => {
      line = line.then(async () => {
        if (live) await draw(isLive).catch((error) => live && fail(error));
      });
    }, REST_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [photo, id, side]);
  useEffect(
    () => () => {
      const { picture } = now.current;
      if (picture) setTimeout(() => picture.close(), 1000);
      now.current = { ...NONE, of: null };
      drawn.current = '';
    },
    [],
  );
  // Another version's picture says nothing of this one.
  return shown.of === (id ?? null) ? shown : NONE;
}
