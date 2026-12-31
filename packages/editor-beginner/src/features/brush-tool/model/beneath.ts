import { groupChain, type PhotoDocument, underPaint } from '@photo/doc';
import { layerFrame, pictureWithSoon, usePhotoStore } from '@photo/editor';
import type { Rect, Stroke } from '@photo/engine';

import { picturePart } from '../../../shared/lib/stage/picture-part';

/*
 * The photo under the paint a stroke goes on: what a brush that reaches
 * only like colors looks at. Drawn before the first stroke and kept while
 * nothing under the paint changes. One a photo.
 */

type Under = Pick<PhotoDocument, 'steps' | 'groups'>;

type Kept = {
  of: Under;
  full: boolean;
  picture: ImageBitmap | null;
  coming: AbortController;
};

const kept = new Map<string, Kept>();

/** Photos shown no larger than this on their long side are drawn at the preview's size. */
const PREVIEW = 2048;

const isSame = (a: Under, b: Under) =>
  a.steps.length === b.steps.length &&
  a.steps.every((step, i) => step === b.steps[i]) &&
  b.steps.every(({ groupId }) =>
    groupChain(b.groups, groupId).every((id) => a.groups[id] === b.groups[id]),
  );

/** Has it at hand; `side`: how long the photo is on the screen. */
export function beneathReady(photoId: string, stroke: Stroke, side: number) {
  const photo = usePhotoStore.getState().photos[photoId];
  const of = photo && underPaint(photo, stroke);
  if (!of) return;
  const { width, height } = layerFrame(photo);
  const full = side > PREVIEW && Math.max(width, height) > PREVIEW;
  const there = kept.get(photoId);
  if (there && isSame(there.of, of) && (there.full || !full)) return;
  forgetBeneath(photoId);
  const now: Kept = { of, full, picture: null, coming: new AbortController() };
  kept.set(photoId, now);
  const wanted = () => kept.get(photoId) === now;
  const { signal } = now.coming;
  pictureWithSoon(photoId, () => of, wanted, { full, signal }).then(
    (picture) => {
      now.picture = picture;
    },
    (error) => {
      if (wanted()) console.warn(error);
    },
  );
}

export function forgetBeneath(photoId: string) {
  const now = kept.get(photoId);
  if (!now) return;
  kept.delete(photoId);
  now.coming.abort();
  now.picture?.close();
}

/** What is there of it in a part of the photo (0–1); null while there is none. */
export function beneathIn(photoId: string, part: Rect): ImageBitmap | null {
  const picture = kept.get(photoId)?.picture;
  return picture ? picturePart([{ picture }], part, picture) : null;
}
