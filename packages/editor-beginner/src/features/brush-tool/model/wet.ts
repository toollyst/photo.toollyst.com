import { aloneJobs, paintedOn, strokesOn } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureWithSoon,
  usePhotoStore,
} from '@photo/editor';
import type { Cover, Rect, Stroke } from '@photo/engine';

import { picturePart } from '../../../shared/lib/stage/picture-part';

/*
 * What a mixer brush that reads only its own layer picks up from: the paint
 * on that layer by itself. It is drawn once and painted on as the hand
 * does; an edit that is no stroke of the hand's has it drawn again.
 */

/** Whether a stroke picks up what is there as it goes. */
export const mixes = ({ erase, brush }: Stroke) => !!brush?.mixer && !erase;

type Kept = {
  /** The layer it is of, as it was then. */
  step: Photo['steps'][number];
  full: boolean;
  canvas: OffscreenCanvas | null;
};

const kept = new Map<string, Kept>();

/** Photos shown no larger than this on their long side are drawn at the preview's size. */
const PREVIEW = 2048;

/** Has the layer's own paint at hand; `side`: how long the photo is on the screen. */
export function wetReady(photoId: string, side: number) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo && paintedOn(photo);
  if (!step || !strokesOn(step).length) {
    kept.delete(photoId);
    return;
  }
  const { width, height } = layerFrame(photo);
  const full = side > PREVIEW && Math.max(width, height) > PREVIEW;
  const there = kept.get(photoId);
  if (there?.step === step && (there.full || !full)) return;
  const now: Kept = { step, full, canvas: null };
  kept.set(photoId, now);
  const at = photo.steps.indexOf(step);
  void pictureWithSoon(
    photoId,
    () => ({ steps: photo.steps.slice(0, at), groups: photo.groups }),
    () => kept.get(photoId) === now,
    { full, alone: aloneJobs(photo, step.id, { unmixed: true }) },
  ).then(
    (picture) => {
      if (!picture) return;
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      canvas.getContext('2d')?.drawImage(picture, 0, 0);
      picture.close();
      now.canvas = canvas;
      // Painted on meanwhile.
      if (now.step !== step) {
        kept.delete(photoId);
        wetReady(photoId, side);
      }
    },
    (error) => console.warn(error),
  );
}

/** A stroke of the hand's is on the layer: on its picture here too. */
export function wetPainted(
  photoId: string,
  { canvas: cover, box }: Cover,
  erase: boolean,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo && paintedOn(photo);
  const now = kept.get(photoId);
  if (!step || now?.step.id !== step.id) return;
  now.step = step;
  const context = now.canvas?.getContext('2d');
  if (!now.canvas || !context) return;
  const { width, height } = now.canvas;
  context.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  context.drawImage(
    cover,
    box.x * width,
    box.y * height,
    box.width * width,
    box.height * height,
  );
}

export const forgetWet = (photoId: string) => {
  kept.delete(photoId);
};

/** What is there of it in a part of the photo (0–1); null while there is none. */
export function wetIn(photoId: string, part: Rect): ImageBitmap | null {
  const canvas = kept.get(photoId)?.canvas;
  return canvas ? picturePart([{ picture: canvas }], part, canvas) : null;
}
