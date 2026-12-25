import { ownEnd } from '@photo/doc';
import { renderEngine, soFarName } from '@photo/engine';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { onStepsMade, stepIsOf } from '../model/made-from';
import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

/** The photo as opened, before any of its steps. */
const SOURCE = 'source';

/** The step whose picture is the photo's own, as its own settings make it, without what is on its layers; `source` with none. */
export const ownPictureOf = (photo: Pick<Photo, 'steps' | 'groups'>): string =>
  photo.steps[ownEnd(photo) - 1]?.id ?? SOURCE;

/**
 * Which picture the worker has now after a step (its id, or `source`): what
 * it is made from (`chain`), and whether it is a preview, a smaller copy of
 * the picture to come. Null while there is none. Another picture is another
 * of these.
 */
export function pictureAfter(
  photoId: string,
  step: string,
  { results } = usePhotoStore.getState(),
): { chain: string; preview: boolean } | null {
  if (step === SOURCE) return { chain: SOURCE, preview: false };
  const of = results[photoId];
  const preview = of?.previews?.[step];
  if (preview) {
    return { chain: soFarName(preview.chain, preview.soFar), preview: true };
  }
  const chain = of?.steps[step]?.chain;
  return chain ? { chain, preview: false } : null;
}

/** Whether the worker's picture after a step is that step's as the photo is now, not as it was before an edit under it. */
const isMade = (photoId: string, step: string): boolean => {
  const photo = usePhotoStore.getState().photos[photoId];
  return !!photo && (step === SOURCE || stepIsOf(photoId, photo, step));
};

/** An open photo's picture after a step, as the window has it. */
export type StepPicture = {
  /** Pixel for pixel. Null until it is here; the last one while the next is drawn. */
  picture: ImageBitmap | null;
  /**
   * The same at a press, only when it is that step's picture as the photo is
   * now (its preview is): null while it is still on its way.
   */
  now: () => ImageBitmap | null;
};

export function useStepPictureNow(
  photoId: string,
  step: string | null,
): StepPicture {
  const of = usePhotoStore((s) => {
    if (!step || !s.photos[photoId]) return null;
    const now = pictureAfter(photoId, step, s);
    // The full picture is another one than its preview.
    return `${step} ${now?.preview ? 'preview ' : ''}${now?.chain ?? ''}`;
  });
  const [held, setHeld] = useState<{
    picture: ImageBitmap;
    step: string;
    chain: string | undefined;
  } | null>(null);

  useEffect(() => {
    if (!of) return;
    let wanted = true;
    const [key] = of.split(' ');
    const chain = of.split(' ').at(-1);
    renderEngine.frame(photoId, key, { preview: true }).then(
      (picture) => {
        if (wanted) setHeld({ picture, step: key, chain });
        else picture.close();
      },
      // Not drawn yet: its own result asks again.
      () => {},
    );
    return () => {
      wanted = false;
    };
  }, [photoId, of]);
  useEffect(() => () => held?.picture.close(), [held]);

  const latest = useRef(held);
  useLayoutEffect(() => {
    latest.current = held;
  });
  return {
    picture: held?.picture ?? null,
    now() {
      const { current } = latest;
      return step &&
        current?.step === step &&
        current.chain === pictureAfter(photoId, step)?.chain &&
        isMade(photoId, step)
        ? current.picture
        : null;
    },
  };
}

/** `useStepPictureNow`'s picture alone. */
export const useStepPicture = (
  photoId: string,
  step: string | null,
): ImageBitmap | null => useStepPictureNow(photoId, step).picture;

/**
 * Waits until the worker has the picture after a step as the photo is now
 * (a preview of it is). False when it can't be drawn, or the photo or the
 * step is gone.
 */
export const stepMade = (photoId: string, step: string): Promise<boolean> =>
  new Promise((resolve) => {
    const look = () => {
      const { photos, computing } = usePhotoStore.getState();
      const photo = photos[photoId];
      const there =
        step === SOURCE || photo?.steps.some(({ id }) => id === step);
      const done = !photo || !there ? false : isMade(photoId, step) || null;
      // The run ended, and it isn't there: it failed.
      const over = done === null && !computing[photoId] ? false : done;
      if (over === null) return;
      stopSteps();
      stopStore();
      resolve(over);
    };
    const stopSteps = onStepsMade(look);
    const stopStore = usePhotoStore.subscribe(look);
    look();
  });

/**
 * An open photo's picture after a step as soon as it is drawn, waiting for
 * no more than that: not for its full size, nor for what is over it. Null
 * when it can't be drawn, or the photo or the step is gone. Close it when
 * done.
 */
export async function stepPictureSoon(
  photoId: string,
  step: string,
): Promise<ImageBitmap | null> {
  if (!(await stepMade(photoId, step))) return null;
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  // The worker may not have it yet: it is what the first run opens.
  void renderEngine.open(photoId, photo.source.blob);
  return renderEngine.frame(photoId, step, { preview: true }).catch(() => null);
}

/** An open photo's own picture: what the white balance dropper looks at. */
export const useOwnPicture = (photoId: string): ImageBitmap | null =>
  useStepPicture(
    photoId,
    usePhotoStore((s) => {
      const photo = s.photos[photoId];
      return photo ? ownPictureOf(photo) : null;
    }),
  );
