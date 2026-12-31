import type { PhotoDocument } from '@photo/doc';
import {
  type Photo,
  paintedPicture,
  pictureWithSoon,
  stepPictureSoon,
  usePhotoStore,
} from '@photo/editor';
import { hashString, stableStringify } from '@photo/engine';
import { useEffect, useMemo, useState } from 'react';

import type { NoBefore } from '../../../shared/model/stage/before';
import { layersAt, useMoment } from '../../../shared/model/stage/moments';

const SOURCE = 'source';

/** A picture drawn again as `key` is another, the last one there until then. */
function usePicture(
  key: string | null,
  ask: (wanted: () => boolean) => Promise<ImageBitmap | null>,
): ImageBitmap | null {
  const [picture, setPicture] = useState<{
    key: string;
    bitmap: ImageBitmap;
  } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked as the key says
  useEffect(() => {
    if (key === null) return;
    let gone = false;
    ask(() => !gone).then(
      (bitmap) => {
        if (!bitmap) return;
        if (gone) bitmap.close();
        else setPicture({ key, bitmap });
      },
      () => {
        // None of it: a stroke shows as it is painted, tinted.
      },
    );
    return () => {
      gone = true;
    };
  }, [key]);
  useEffect(() => () => picture?.bitmap.close(), [picture]);
  return key !== null && picture?.key === key ? picture.bitmap : null;
}

/** The moment the brush paints from, as a brush sees it: what is ready of it, or why there is none. */
export function usePainted(photo: Photo) {
  const moment = useMoment('paint', photo.id);
  const from = usePhotoStore((s) => layersAt(photo.id, moment, s));
  const painted = useMemo(
    () => (from === undefined ? null : paintedPicture(photo, from)),
    [photo, from],
  );
  return { moment, painted };
}

/**
 * What a stroke shows as it is painted: the photo as it was, and under the
 * brush's own layer, for one that takes it back. The size the screen needs.
 */
export function usePaintedPictures(photo: Photo): {
  was: ImageBitmap | null;
  under: ImageBitmap | null;
  why: NoBefore | null;
} {
  const { id: photoId, steps } = photo;
  const { painted } = usePainted(photo);
  const plan = painted && 'plan' in painted ? painted.plan : null;
  const key = useMemo(
    () => plan && hashString(stableStringify(plan.under)),
    [plan],
  );
  const was = usePicture(key, (wanted) =>
    pictureWithSoon(
      photoId,
      () =>
        (plan?.kept ?? null) as Pick<PhotoDocument, 'steps' | 'groups'> | null,
      wanted,
      { keptOnly: true },
    ),
  );
  // The photo under the layer strokes go on, or all of it before there is one.
  const top = steps.findLast((step) => step.paintsBack && step.enabled);
  const at = top ? steps.indexOf(top) : steps.length;
  const below = steps[at - 1]?.id ?? SOURCE;
  const chain = usePhotoStore((s) => s.results[photoId]?.steps[below]?.chain);
  const under = usePicture(`${below} ${chain ?? ''}`, () =>
    stepPictureSoon(photoId, below),
  );
  return { was, under, why: painted && 'why' in painted ? painted.why : null };
}
